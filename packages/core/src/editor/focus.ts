import type { Emitter } from "../events/emitter.ts";
import type { EventMap } from "../events/types.ts";
import { type Kernel, resolveFocusPosition } from "../kernel/index.ts";

/** Argument of `editor.focus`. */
export type FocusTarget = "start" | "end" | "all" | number | boolean | undefined;

/**
 * `editor.focus()` that never throws: before the view is mounted the request is remembered and applied on mount;
 * after destroy it is a no-op (EC-SEL-18). No argument keeps the current selection (TipTap's `true` would jump to start).
 */
export function createFocus(
  kernel: Kernel,
  destroyed: () => boolean,
): { focus(where?: FocusTarget): void; applyPending(): void } {
  let pending: { where: FocusTarget } | null = null;
  const run = (where: FocusTarget): void => {
    const { view } = kernel.tiptap;
    const target = resolveFocusPosition(kernel.state.doc, where);
    if (where === false || (!target && view.hasFocus())) return;
    // At once, unlike TipTap's own `focus`. That one waits a frame, and what took the focus in it (a dialog the host
    // opens, another editor) lost it again; in Safari it focuses the element before the selection is restored, and the
    // words selected before a choice in a toolbar menu no longer were.
    if (!view.editable && view.dom.dataset["satrainMode"] === "commentOnly")
      view.dom.focus({ preventScroll: true });
    view.focus();
    // The focus coming back (a menu closed, a choice was made) never moves the page: only a place asked for does.
    if (!target) return;
    // Also when the caret is there already: a place that was asked for is a choice (see `sync/own-line.ts`).
    kernel.dispatch(kernel.state.tr.setSelection(target).scrollIntoView());
  };
  return {
    focus(where) {
      if (destroyed()) return;
      if (!kernel.isMounted) pending = { where };
      else run(where);
    },
    applyPending() {
      if (!pending || destroyed()) return;
      const { where } = pending;
      pending = null;
      run(where);
    },
  };
}

/** Re-emit the view's focus and blur as editor events and let subscribers (toolbars, status) re-read their state. */
export function forwardFocusEvents(
  tiptap: Kernel["tiptap"],
  emitter: Emitter<EventMap>,
  notify: () => void,
): void {
  tiptap.on("focus", () => {
    emitter.emit("focus", undefined);
    notify();
  });
  tiptap.on("blur", () => {
    emitter.emit("blur", undefined);
    notify();
  });
}
