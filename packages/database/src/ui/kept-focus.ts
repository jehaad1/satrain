import { activeElementOf, rootOf } from "@satrain/react";
import { useCallback, useEffect, useRef } from "react";

/** What had the focus last: its element, the thing it belongs to, and whether that was a cell of the table. */
interface Last {
  readonly el: HTMLElement | null;
  readonly id: string | null;
  readonly cell: boolean;
}

const ITEM = "[data-event], [data-focus], [data-row]";
const CELL = "[data-cell][tabindex='0']";

const placeOf = (el: HTMLElement): Last => {
  const { event, focus, row } = el.closest<HTMLElement>(ITEM)?.dataset ?? {};
  return { el, id: event ?? focus ?? row ?? null, cell: el.closest("[data-cell]") !== null };
};

/** Where the focus belongs now, or nothing while the thing is only out of sight for a moment. */
function targetOf(
  root: HTMLElement,
  { id, cell }: Last,
  exists: (id: string) => boolean,
): HTMLElement | null {
  if (id === null) return null;
  // The table knows which of its cells is the current one.
  if (cell) return root.querySelector<HTMLElement>(CELL);
  const name = CSS.escape(id);
  const item = root.querySelector<HTMLElement>(
    `[data-event="${name}"], [data-focus="${name}"], [data-row="${name}"]`,
  );
  if (item)
    return item.hasAttribute("tabindex") || item.matches("button")
      ? item
      : (item.querySelector<HTMLElement>(CELL) ?? root.querySelector<HTMLElement>(CELL));
  if (exists(id)) return null;
  return (
    root.querySelector<HTMLElement>("[data-row][tabindex='0'], [data-event]") ??
    root.querySelector<HTMLElement>(".satrain-db-new")
  );
}

/**
 * Keeps the keyboard in the database. A card that lands in another column, an event on another day, a row that is
 * deleted or a name that is done being typed takes its element out of the page, and the browser then gives the focus to
 * nothing: undo would do nothing at all. The focus goes to the same thing in its new place, or to a neighbor when it is
 * gone. A press or a focus somewhere else ends that at once.
 *
 * @returns gives the focus to a row, an event or a column by its id, also when it is drawn a moment later.
 */
export function useKeptFocus(
  root: HTMLElement | null,
  exists: (id: string) => boolean,
): (id: string) => void {
  const last = useRef<Last | null>(null);
  const known = useRef(exists);
  known.current = exists;
  useEffect(() => {
    const doc = root?.ownerDocument;
    const Observer = doc?.defaultView?.MutationObserver;
    if (!root || !doc || !Observer) return;
    const tree = rootOf(root);
    const onFocus = (e: Event): void => {
      const el = e.target as HTMLElement; // as-ok: DOM event target
      last.current = root.contains(el) ? placeOf(el) : null;
    };
    const onPress = (): void => {
      last.current = null;
    };
    const observer = new Observer(() => {
      const at = last.current;
      if (!at) return;
      const active = activeElementOf(root);
      if (active && active !== doc.body) return;
      const el = at.el?.isConnected && !at.cell ? at.el : targetOf(root, at, known.current);
      el?.focus({ preventScroll: true });
    });
    observer.observe(root, { childList: true, subtree: true });
    tree.addEventListener("focusin", onFocus);
    doc.addEventListener("pointerdown", onPress, true);
    return () => {
      observer.disconnect();
      tree.removeEventListener("focusin", onFocus);
      doc.removeEventListener("pointerdown", onPress, true);
    };
  }, [root]);
  return useCallback(
    (id) => {
      const next: Last = { el: null, id, cell: false };
      last.current = next;
      if (root) targetOf(root, next, () => true)?.focus({ preventScroll: true });
    },
    [root],
  );
}
