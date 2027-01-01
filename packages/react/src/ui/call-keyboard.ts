/** The real field takes over within this long (ms), or the stand-in goes. */
const WAIT_MS = 1500;

/**
 * Call this in the press that opens a field: an iPhone brings its keyboard only for a focus given during the press, and a
 * sheet is on the page a moment later. An unseen field has the focus until then, and goes when it loses it.
 */
export function callKeyboard(from: HTMLElement): void {
  const doc = from.ownerDocument;
  const field = doc.createElement("input");
  field.setAttribute("aria-hidden", "true");
  field.tabIndex = -1;
  // In sight and with 16 px letters, or Safari would move or zoom the page to it.
  field.style.cssText =
    "position:fixed;inset:40% auto auto 0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px";
  from.parentElement?.append(field);
  const gone = (): void => {
    clearTimeout(timer);
    field.removeEventListener("blur", gone);
    field.remove();
  };
  const timer = setTimeout(gone, WAIT_MS);
  field.addEventListener("blur", gone);
  field.focus({ preventScroll: true });
}
