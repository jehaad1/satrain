/** An attribute that `renderHTML` writes itself: `null` unless `parseHTML` finds it. */
export const ownAttr = (
  parseHTML: (el: HTMLElement) => unknown,
): {
  readonly default: null;
  readonly rendered: false;
  readonly parseHTML: (el: HTMLElement) => unknown;
} => ({ default: null, rendered: false, parseHTML });
