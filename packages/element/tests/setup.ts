// jsdom has no layout: ProseMirror measures through these.
const rect = (): DOMRect =>
  ({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: 0,
    height: 0,
    toJSON: () => ({}),
  }) as DOMRect;
// (The server test runs without a page.)
if (typeof Range !== "undefined") {
  Range.prototype.getBoundingClientRect = rect;
  Range.prototype.getClientRects = () =>
    ({
      length: 0,
      item: () => null,
      [Symbol.iterator]: function* () {
        /* no rects */
      },
    }) as unknown as DOMRectList;
  Element.prototype.scrollIntoView = () => undefined;
}
// React's own test flag must stay off: the element renders outside of any test helper, as in a page.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;
