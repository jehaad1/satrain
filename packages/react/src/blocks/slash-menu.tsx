import { asOneStep, type TriggerInfo } from "@satrain/core";
import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { createPositionService } from "../geometry/position-service.ts";
import { useEditorState } from "../hooks/use-editor-state.ts";
import { Icon } from "../ui/icon.tsx";
import { Overlay } from "../ui/overlay.tsx";
import { availableItems, type BlockItem, groupItems, labelOf } from "./catalog.ts";
import { filterItems } from "./catalog-search.ts";

const sameTrigger = (a: TriggerInfo | null, b: TriggerInfo | null): boolean =>
  a === b ||
  (a !== null && b !== null && a.trigger === b.trigger && a.from === b.from && a.query === b.query);

/**
 * Words that are plainly not looking for a block ("/ or so", "/tazzqq"): nothing matches, and there is a space or more
 * letters than a slip of the finger explains. The menu steps aside, and is back if the words are taken back.
 */
const notACommand = (query: string): boolean => /\s/.test(query) || query.length > 5;

/**
 * The `/` menu: a listbox of block types filtered by what was typed. The editor owns the trigger state
 * (`editor.trigger`); this component renders it, owns ↑ ↓ ↵ ⇥ ⎋ while open and runs the choice.
 */
export function SlashMenu(): React.JSX.Element | null {
  const { editor, announce, ui, classNames } = useEditorContext();
  const slashUI = ui?.slash;
  const trigger = useEditorState(editor, (e) => e.trigger.current(), sameTrigger);
  const slash = trigger?.trigger === "/";
  const query = trigger?.query ?? "";
  // Databases are offered once somebody can make them, also when that is after the menu opened.
  const databases = useSyncExternalStore(
    editor.databases.subscribe,
    () => editor.databases.provider !== null,
    () => false,
  );
  /** Under headings while nothing is typed; by relevance, without them, once something is. */
  // biome-ignore lint/correctness/useExhaustiveDependencies: `databases` changes what is available
  const groups = useMemo(() => {
    if (!slash) return [];
    const all = availableItems(editor, slashUI);
    return query.trim() === ""
      ? groupItems(all, slashUI?.order)
      : [{ group: null, items: filterItems(editor, all, query) }];
  }, [editor, editor.t, slash, query, slashUI, databases]);
  const items = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  const open = slash && (items.length > 0 || !notACommand(query));
  const [active, setActive] = useState(0);
  const listId = useId();
  const service = useMemo(
    () => createPositionService(() => (editor.isMounted ? editor.tiptap.view : null)),
    [editor],
  );
  const from = trigger?.from ?? -1;
  const anchor = useMemo(
    () => (open && from >= 0 && editor.isMounted ? service.anchorFor(from, from + 1) : null),
    [open, from, editor, service],
  );
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const activeRef = useRef(active);
  activeRef.current = active;

  // A new query restarts the highlight at the best match.
  const [seenQuery, setSeenQuery] = useState(query);
  if (seenQuery !== query) {
    setSeenQuery(query);
    setActive(0);
  }

  const run = useCallback(
    (item: BlockItem): void => {
      asOneStep(editor, () => {
        editor.trigger.consume();
        item.run(editor);
      });
      editor.focus();
    },
    [editor],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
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
          run(item);
        } else editor.trigger.close();
      } else if (e.key === "Escape") {
        swallow();
        editor.trigger.close(); // the typed text stays
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open, editor, run]);

  // Announce the result count (debounced by the provider's live region) and expose the active option to AT.
  useEffect(() => {
    if (open) announce(editor.t.t("slash.results", { count: items.length }));
  }, [open, items.length, editor, announce]);
  useEffect(() => {
    if (!open || !editor.isMounted) return;
    const dom = editor.tiptap.view.dom;
    dom.setAttribute("aria-controls", listId);
    const item = items[active];
    if (item) dom.setAttribute("aria-activedescendant", `${listId}-${item.id}`);
    return () => {
      dom.removeAttribute("aria-controls");
      dom.removeAttribute("aria-activedescendant");
    };
  }, [open, editor, listId, items, active]);

  if (!open) return null;
  const option = (item: BlockItem): React.JSX.Element => {
    const i = items.indexOf(item);
    return (
      <div
        key={item.id}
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
        onMouseMove={() => setActive(i)}
        onClick={() => run(item)}
        onKeyDown={undefined}
      >
        {item.glyph ?? <Icon name={item.icon} />}
        <span className="satrain-menu-label">{labelOf(editor, item)}</span>
        {item.hint ? (
          <span className="satrain-menu-hint" dir="ltr">
            {item.hint}
          </span>
        ) : null}
      </div>
    );
  };
  return (
    <Overlay
      open
      anchor={anchor}
      sheet="typing"
      closedBy="caret"
      className={["satrain-menu satrain-slash", classNames?.slash].filter(Boolean).join(" ")}
      placement="bottom-start"
      beside
      onDismiss={() => editor.trigger.close()}
    >
      <div
        id={listId}
        role="listbox"
        aria-label={editor.t.t("slash.label")}
        // A list that scrolls must be reachable by itself (axe); a press on it leaves the focus in the text.
        tabIndex={0}
        onMouseDown={(e) => e.preventDefault()}
      >
        {items.length === 0 ? (
          <div className="satrain-menu-empty" role="presentation">
            {editor.t.t("slash.empty")}
          </div>
        ) : (
          groups.map(({ group, items: members }) =>
            group ? (
              // biome-ignore lint/a11y/useSemanticElements: a group of options inside a listbox, not of form fields
              <div key={group} role="group" aria-label={editor.t.t(`slash.group.${group}`)}>
                <div className="satrain-menu-heading" role="presentation">
                  {editor.t.t(`slash.group.${group}`)}
                </div>
                {members.map(option)}
              </div>
            ) : (
              members.map(option)
            ),
          )
        )}
      </div>
    </Overlay>
  );
}
