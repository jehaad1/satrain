import {
  asOneStep,
  emojiLabel,
  formatDateValue,
  parseDateText,
  searchEmoji,
  type TriggerInfo,
} from "@satrain/core";
import {
  Fragment,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { fold } from "../blocks/catalog-search.ts";
import { useEditorContext } from "../context/editor-context.tsx";
import { MentionsContext } from "../context/mentions.ts";
import { createPositionService } from "../geometry/position-service.ts";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { HeldKeys, type Wants } from "../lazy/held-keys.tsx";
import { Overlay } from "../ui/overlay.tsx";
import { dueHere, useDueRows } from "./due-items.ts";
import { type NoteLinkDirectory, noteItems, useNoteResults } from "./note-items.ts";
import { peopleHere } from "./people-here.ts";

export type { NoteLinkDirectory, NoteLinkRef } from "./note-items.ts";

/** One result of a mention directory. */
export interface MentionRef {
  readonly id: string;
  readonly label: string;
  readonly href?: string;
}
/** Host adapter for `@` mentions (`UserDirectory` / `PageDirectory`): async, abortable, JSON-safe. */
export interface MentionDirectory {
  search(query: string, ctx: { readonly signal: AbortSignal }): Promise<readonly MentionRef[]>;
}
/** Directories behind the `@` menu, and the notes behind the `[[` picker. */
export interface MentionDirectories {
  readonly users?: MentionDirectory;
  readonly pages?: MentionDirectory;
  readonly notes?: NoteLinkDirectory;
}

interface Item {
  readonly id: string;
  readonly glyph: string;
  /** A drawn mark instead of a glyph: people, pages, notes, dates. */
  readonly drawn?: "note" | "new" | "due" | "date" | "person";
  /** The heading it stands under. */
  readonly group?: "dates" | "people" | "pages";
  readonly label: string;
  readonly hint?: string;
  readonly run: () => void;
}

// module-state-ok: immutable
const PICKS: Wants = { key: (e) => (e.key === "Enter" || e.key === "Tab") && !e.shiftKey };

/** The days on offer, by the names people type. */
const DAYS = ["today", "tomorrow"] as const;

const same = (a: TriggerInfo | null, b: TriggerInfo | null): boolean =>
  a === b ||
  (a !== null && b !== null && a.trigger === b.trigger && a.from === b.from && a.query === b.query);

interface Found {
  readonly users: readonly MentionRef[];
  readonly pages: readonly MentionRef[];
  /** What was asked for; `null`: no answer yet. */
  readonly query: string | null;
}
const NOTHING: Found = { users: [], pages: [], query: null };

/** Mention results for a query, debounced and abortable; stale answers never overwrite newer ones. */
function useDirectory(
  directories: MentionDirectories,
  query: string,
  active: boolean,
  /** Rest between two questions, ms. What the page knows by itself needs none. */
  rest: number,
): Found {
  const [found, setFound] = useState(NOTHING);
  useEffect(() => {
    if (!active) {
      setFound(NOTHING);
      return;
    }
    const controller = new AbortController();
    const look = (): void => {
      const ask = (d?: MentionDirectory): Promise<readonly MentionRef[]> =>
        d ? d.search(query, { signal: controller.signal }).catch(() => []) : Promise.resolve([]);
      void Promise.all([ask(directories.users), ask(directories.pages)]).then(([users, pages]) => {
        if (!controller.signal.aborted)
          setFound({ users: users.slice(0, 6), pages: pages.slice(0, 6), query });
      });
    };
    const timer = rest > 0 && query !== "" ? setTimeout(look, rest) : undefined;
    if (timer === undefined) look();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [directories, query, active, rest]);
  return found;
}

/**
 * The `@` menu (people, pages, dates) and the `:` menu (emoji): one listbox, owned by the editor's trigger state
 * like the slash menu. Dates are previewed before commit and never guessed (EC-DAT-03).
 */
export function InlineMenu({
  directories: given,
}: {
  /** Default: those of the `<Editor>` around it. Without any, the people in the document and in its comments. */
  readonly directories?: MentionDirectories;
}): React.JSX.Element | null {
  const { editor, announce } = useEditorContext();
  const source = useContext(MentionsContext);
  const host = source?.host ?? editor;
  const wanted = given ?? source?.directories;
  const directories = useMemo<MentionDirectories>(
    () => ({ ...wanted, users: wanted?.users ?? peopleHere(host) }),
    [wanted, host],
  );
  const trigger = useEditorState(editor, (e) => e.trigger.current(), same);
  const raw = trigger?.query ?? "";
  const kind =
    trigger?.trigger === "@"
      ? "@"
      : trigger?.trigger === ":"
        ? ":"
        : trigger?.trigger === "[" && raw.startsWith("[") && !raw.includes("]")
          ? "[["
          : null;
  const query = kind === "[[" ? raw.slice(1) : raw;
  const open = kind !== null && (kind !== ":" || query.length > 0);
  const peopleFirst = source?.peopleFirst === true;
  const found = useDirectory(
    directories,
    query,
    open && kind === "@",
    wanted?.users || wanted?.pages ? 150 : 0,
  );
  const notes = useNoteResults(directories?.notes, query, open && kind === "[[");
  // On a checklist item the dates are due dates: a live preview of the words, then quick picks.
  const task = open && kind === "@" && dueHere(editor);
  const dues = useDueRows(editor, query, task);
  const lang = editor.locale;

  const consume = useCallback(
    (fn: () => void): void => {
      asOneStep(editor, () => {
        editor.trigger.consume();
        fn();
      });
      editor.focus();
    },
    [editor],
  );

  const items = useMemo<readonly Item[]>(() => {
    if (!open) return [];
    if (kind === "[[")
      return noteItems(editor, directories?.notes, query, notes, consume).map((n) => ({
        ...n,
        glyph: "",
      }));
    if (kind === ":") {
      return searchEmoji(query, 8).map((x) => ({
        id: `emoji-${x.name}`,
        glyph: x.char,
        label: emojiLabel(x, editor.locale),
        run: () => consume(() => editor.commands.insertEmoji(x.name)),
      }));
    }
    const out: Item[] = (dues ?? []).map((row) => ({
      id: row.id,
      glyph: "",
      drawn: "due",
      label: row.label,
      hint: row.detail,
      run: () => consume(() => editor.commands.insertDue({ date: row.value, text: row.raw })),
    }));
    // The days wait for the people, or these would push them down under a pointer.
    if (peopleFirst && found.query === null) return out;
    const days: Item[] = [];
    const now = new Date();
    // The two on offer stay while their name is being typed ("@tom"); other words are read as a date once they are one.
    const names = DAYS.map((word) => ({ word, name: editor.t.t(`date.${word}`) })).filter((day) =>
      [day.word, day.name].some((name) => fold(name).startsWith(fold(query))),
    );
    const dates = names.length > 0 ? names : [{ word: query, name: null }];
    for (const { word: text, name } of task ? [] : dates) {
      const c = parseDateText(text, now, lang);
      if (!c) continue;
      const shown = formatDateValue(c.value, c.hasTime, { locale: lang });
      if (shown)
        days.push({
          id: `date-${text}`,
          glyph: "",
          drawn: "date",
          group: "dates",
          // They go by name, with the day they stand for; typed words show the day they were read as.
          label: name ?? shown,
          hint: name === null ? text : shown,
          run: () =>
            consume(() => editor.commands.insertDate({ value: c.value, hasTime: c.hasTime })),
        });
    }
    if (!peopleFirst) out.push(...days);
    for (const [list, mentionKind] of [
      [found.users, "user"],
      [found.pages, "page"],
    ] as const)
      for (const r of list)
        out.push({
          id: `${mentionKind}-${r.id}`,
          glyph: "",
          drawn: mentionKind === "user" ? "person" : "note",
          group: mentionKind === "user" ? "people" : "pages",
          label: r.label,
          run: () =>
            consume(() =>
              editor.commands.insertMention({
                kind: mentionKind,
                targetId: r.id,
                label: r.label,
                href: r.href ?? null,
              }),
            ),
        });
    if (peopleFirst) out.push(...days);
    return out;
  }, [
    open,
    kind,
    query,
    found,
    notes,
    directories,
    editor,
    consume,
    lang,
    task,
    dues,
    peopleFirst,
  ]);

  const [active, setActive] = useState(0);
  const [seen, setSeen] = useState(query);
  if (seen !== query) {
    setSeen(query);
    setActive(0);
  }
  const listId = useId();
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const activeRef = useRef(active);
  activeRef.current = active;
  const service = useMemo(
    () => createPositionService(() => (editor.isMounted ? editor.tiptap.view : null)),
    [editor],
  );
  const from = trigger?.from ?? -1;
  const anchor = useMemo(
    () => (open && from >= 0 && editor.isMounted ? service.anchorFor(from, from + 1) : null),
    [open, from, editor, service],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      // The trigger may have ended before this render caught up ("@tomorrow " became a chip): keys are the editor's.
      if (!editor.trigger.current()) return;
      const list = itemsRef.current;
      const swallow = (): void => {
        e.preventDefault();
        e.stopPropagation();
      };
      if (e.key === "ArrowDown" && list.length > 0) {
        swallow();
        setActive((i) => (i + 1) % list.length);
      } else if (e.key === "ArrowUp" && list.length > 0) {
        swallow();
        setActive((i) => (i - 1 + list.length) % list.length);
      } else if ((e.key === "Enter" || e.key === "Tab") && !e.shiftKey) {
        const item = list[activeRef.current];
        if (item) {
          swallow();
          item.run();
        } else editor.trigger.close(); // nothing matched: Enter is an ordinary Enter
      } else if (e.key === "Escape") {
        swallow();
        editor.trigger.close();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, editor]);

  useEffect(() => {
    if (open) announce(editor.t.t("slash.results", { count: items.length }));
  }, [open, items.length, editor, announce]);

  // Enter picks the first row. While that is one that an answer still has to bring, it waits, with what is typed next.
  const late =
    open &&
    kind === "@" &&
    active === 0 &&
    found.query !== query &&
    items[0]?.drawn !== "due" &&
    (peopleFirst || items[0]?.drawn !== "date");
  const early = late ? <HeldKeys wants={PICKS} /> : null;
  if (!open || items.length === 0) return early;
  return (
    <>
      {early}
      <Overlay
        open
        anchor={anchor}
        sheet="typing"
        closedBy="caret"
        className="satrain-menu satrain-slash"
        placement="bottom-start"
        beside
        onDismiss={() => editor.trigger.close()}
      >
        <div
          id={listId}
          role="listbox"
          // A list that scrolls must be reachable by itself (axe); a press on it leaves the focus in the text.
          tabIndex={0}
          onMouseDown={(e) => e.preventDefault()}
          aria-label={editor.t.t(
            kind === ":" ? "emoji.search" : kind === "[[" ? "noteLink.search" : "mention.search",
          )}
        >
          {items.map((item, i) => {
            const headed = item.group !== undefined && item.group !== items[i - 1]?.group;
            return (
              <Fragment key={item.id}>
                {headed && item.group ? (
                  <div className="satrain-menu-heading" role="presentation">
                    {editor.t.t(`mention.${item.group}`)}
                  </div>
                ) : null}
                <div
                  id={`${listId}-${item.id}`}
                  role="option"
                  aria-selected={i === active}
                  tabIndex={-1}
                  ref={(el) => {
                    if (i === active) el?.scrollIntoView?.({ block: "nearest" });
                  }}
                  className="satrain-menu-item"
                  data-highlighted={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  // Only a pointer that moves picks a row: a menu that opens under a resting pointer keeps its first row.
                  onMouseMove={() => {
                    if (activeRef.current !== i) setActive(i);
                  }}
                  onClick={item.run}
                  onKeyDown={undefined}
                >
                  {item.drawn ? (
                    <span
                      aria-hidden="true"
                      className="satrain-inline-note"
                      data-kind={item.drawn}
                    />
                  ) : (
                    <span aria-hidden="true">{item.glyph}</span>
                  )}
                  {/* A name in another script reads its own way, at the same side as the others. */}
                  <span className="satrain-menu-label" dir="auto">
                    {item.label}
                  </span>
                  {/* Typed words and dates read in their own direction, never mirrored. */}
                  {item.hint ? (
                    <span className="satrain-menu-hint" dir="auto">
                      {item.hint}
                    </span>
                  ) : null}
                </div>
              </Fragment>
            );
          })}
        </div>
      </Overlay>
    </>
  );
}
