// jsdom has no layout. The editing view asks the selection for its bounds.
if (typeof Range !== "undefined") {
  Range.prototype.getBoundingClientRect = () => new DOMRect();
  Range.prototype.getClientRects = () => document.body.getClientRects();
  Element.prototype.scrollIntoView = () => undefined;
}
