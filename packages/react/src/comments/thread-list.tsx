import type { SatrainEditor, Thread } from "@satrain/core";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePanelPlace } from "../geometry/beside.ts";
import { blockElement } from "../geometry/block-boxes.ts";
import { withAllMessages } from "../i18n/all-messages.ts";
import { addPanel } from "./panels.ts";
import type { Drafts } from "./reply-field.tsx";
import { ThreadCard, type UserLookup } from "./thread-card.tsx";
import { useAnchoredThreads, useThreads } from "./use-comments.ts";

type Tab = "open" | "resolved" | "orphaned";
const TABS: readonly Tab[] = ["open", "resolved", "orphaned"];

/** As their words follow each other in the page; what has no place there comes last. */
function inReadingOrder(editor: SatrainEditor, threads: readonly Thread[]): readonly Thread[] {
  if (!editor.isMounted) return threads;
  const blocks = new Map<string, number>();
  if (threads.some((thread) => thread.anchor.kind === "block"))
    editor.tiptap.state.doc.descendants((node, pos) => {
      const id: unknown = node.attrs["id"];
      if (typeof id === "string") blocks.set(id, pos);
      return !node.isTextblock;
    });
  const place = ({ id, anchor }: Thread): number =>
    (anchor.kind === "block" ? blocks.get(anchor.blockId) : editor.comments.rangeOf(id)?.from) ??
    Number.MAX_SAFE_INTEGER;
  return threads
    .map((thread) => ({ thread, at: place(thread) }))
    .sort((a, b) => a.at - b.at)
    .map(({ thread }) => thread);
}

/** All threads of the document under Open / Resolved / Text removed: in a panel of the page, or in what a button opens. */
export function ThreadList({
  editor,
  users,
  className,
  landmark,
  floating = false,
  onOpen,
}: {
  editor: SatrainEditor;
  users?: UserLookup;
  className?: string;
  landmark?: string;
  /** It closes again, so a pressed thread opens beside its words and not here; the focus stays in it. */
  floating?: boolean;
  /** Show the pressed thread somewhere else: on a phone the list covers the page. */
  onOpen?: ((thread: Thread) => void) | undefined;
}): React.JSX.Element {
  const threads = useThreads(editor);
  const { orphaned } = useAnchoredThreads(editor);
  const [tab, setTab] = useState<Tab>("open");
  const [active, setActive] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLElement>(null);
  const place = usePanelPlace(boxRef);
  const drafts = useRef<Drafts>(new Map());
  const id = useId();
  const t = withAllMessages(editor.t);

  useEffect(
    () =>
      editor.on("commentClick", ({ threadIds }) => {
        setActive((cur) => {
          const at = cur ? threadIds.indexOf(cur) : -1;
          const next = threadIds[(at + 1) % threadIds.length] ?? null;
          const thread = editor.comments.store?.threads.getSnapshot().find((x) => x.id === next);
          if (thread) setTab(thread.resolved ? "resolved" : "open");
          return next;
        });
      }),
    [editor],
  );
  useEffect(
    () => (boxRef.current && !floating ? addPanel(editor, boxRef.current) : undefined),
    [editor, floating],
  );
  useEffect(() => () => editor.comments.highlight([]), [editor]);
  useEffect(() => {
    editor.comments.highlight(active ? [active] : []);
    if (!active) return;
    listRef.current
      ?.querySelector(`[data-thread="${CSS.escape(active)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  }, [editor, active]);

  const groups = useMemo(() => {
    const open: Thread[] = [];
    const resolved: Thread[] = [];
    const lost: Thread[] = [];
    for (const th of inReadingOrder(editor, threads))
      (orphaned.has(th.id) ? lost : th.resolved ? resolved : open).push(th);
    return { open, resolved, orphaned: lost };
  }, [editor, threads, orphaned]);
  const shown = groups[tab];
  // Which tab is in sight, for a thread that goes: it leaves the list, or the list leaves with it.
  const inSight = useRef<Tab | null>(tab);
  inSight.current = tab;
  useLayoutEffect(() => {
    inSight.current ??= "open";
    return () => {
      inSight.current = null;
    };
  }, []);
  // A tab for lost words only when there are some.
  const tabs: readonly Tab[] =
    groups.orphaned.length > 0 || tab === "orphaned" ? TABS : TABS.slice(0, 2);
  const jump = (thread: Thread): void => {
    setActive(thread.id);
    if (!editor.isMounted) return;
    const { anchor } = thread;
    const range = editor.comments.rangeOf(thread.id);
    // The caret at the end of the words, for they are not selected: that would bring the toolbar for changing them.
    if (range) editor.selection.set(floating ? range.from : range.to, range.to);
    const words = anchor.kind === "block" ? blockElement(editor, anchor.blockId) : wordsOf(thread);
    words?.scrollIntoView({ block: onOpen ? "center" : "nearest" });
    if (onOpen) onOpen(thread);
    else if (range && !floating) editor.focus();
  };
  const wordsOf = ({ id: threadId }: Thread): HTMLElement | null =>
    editor.tiptap.view.dom.querySelector(`[data-comment-thread="${CSS.escape(threadId)}"]`);
  const label = (k: Tab): string =>
    k === "open"
      ? t.t("comment.tabOpen")
      : k === "resolved"
        ? t.t("comment.tabResolved")
        : t.t("comment.tabOrphaned");
  const Box = floating ? "div" : "aside";
  return (
    <Box
      ref={(el: HTMLElement | null) => {
        boxRef.current = el;
      }}
      className={["satrain-comments", className].filter(Boolean).join(" ")}
      {...(floating ? {} : { "aria-label": landmark ?? t.t("comment.title") })}
      // Then the button above the text opens them (EC-CMT-35).
      hidden={place === "away"}
    >
      <div className="satrain-panel">
        {floating ? null : <h2 className="satrain-comments__title">{t.t("comment.title")}</h2>}
        <div role="tablist" className="satrain-comments__tabs" aria-label={t.t("comment.title")}>
          {tabs.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              data-tab={k}
              id={`${id}${k}`}
              aria-selected={tab === k}
              aria-controls={`${id}panel`}
              tabIndex={tab === k ? 0 : -1}
              className="satrain-comments__tab"
              onClick={() => setTab(k)}
              onKeyDown={(e) => {
                const order = tabs;
                const at = order.indexOf(k);
                const next = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
                if (next === 0) return;
                // Arrow keys follow the reading direction, like the toolbar.
                const dir = editor.dir === "rtl" ? -next : next;
                const target = order[(at + dir + order.length) % order.length];
                if (target) {
                  setTab(target);
                  boxRef.current?.querySelector<HTMLElement>(`[data-tab="${target}"]`)?.focus();
                }
              }}
            >
              {label(k)}
              {groups[k].length > 0 ? (
                <span className="satrain-comments__count">{groups[k].length}</span>
              ) : null}
            </button>
          ))}
        </div>
        <div
          ref={listRef}
          role="tabpanel"
          id={`${id}panel`}
          aria-labelledby={`${id}${tab}`}
          className="satrain-comments__list"
        >
          {shown.length === 0 ? (
            <p className="satrain-comments__empty">{t.t("comment.empty")}</p>
          ) : null}
          {shown.map((thread) => (
            <ThreadCard
              key={thread.id}
              editor={editor}
              thread={thread}
              orphaned={orphaned.has(thread.id)}
              active={active === thread.id}
              {...(users ? { users } : {})}
              drafts={drafts.current}
              brief={floating}
              onJump={jump}
              folds={() => inSight.current === tab}
            />
          ))}
        </div>
      </div>
    </Box>
  );
}
