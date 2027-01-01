/** What a press can be meant for: a control, or the parts of the text that open something. */
const CONTROL =
  "button, [role=button], [role=gridcell], [aria-haspopup], .satrain-due, .satrain-callout__icon, .satrain-prose a[href]";

/** The innermost element of a press that matches. */
export const first = (path: readonly EventTarget[], selector: string): Element | null =>
  path.find((n): n is Element => n instanceof Element && n.matches(selector)) ?? null;

/** The control a press landed on, through shadow trees. */
export const controlIn = (path: readonly EventTarget[]): Element | null => first(path, CONTROL);

/** What a button says that opens a panel. */
export const opens = (
  open: boolean,
): { readonly "aria-haspopup": "dialog"; readonly "aria-expanded": boolean } => ({
  "aria-haspopup": "dialog",
  "aria-expanded": open,
});

/** The control pressed last, after this press or key. What a menu opens belongs to the button that opened the menu. */
export const pressedAfter = (e: Event, before: Element | null): Element | null => {
  const path = e.composedPath();
  if (first(path, "[role=menu]")) return before;
  return e.type === "keydown" ? null : controlIn(path);
};

/** Give the focus to the first of these that is still there: the row of a menu that led to a panel is gone by then. */
export const focusBack = (...places: readonly unknown[]): void => {
  const at = places.find(
    (n): n is HTMLElement =>
      n instanceof HTMLElement && n.isConnected && n !== n.ownerDocument.body,
  );
  at?.focus({ preventScroll: true });
};

/** What the parts of one editor remember for each other, without drawing anything. */
export interface EditorMemory {
  /** The control that was pressed last, until a key is used: whatever opens now was opened by it. */
  pressed: Element | null;
  /** What was typed in a panel that was closed before it was sent, by what it was for. */
  readonly drafts: Map<string, string>;
}
