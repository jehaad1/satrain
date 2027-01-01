/** Firefox, for the few things it does its own way and gives no other sign of. */
export function inFirefox(el: Element): boolean {
  const win = el.ownerDocument.defaultView;
  return win !== null && "mozInnerScreenX" in win;
}
