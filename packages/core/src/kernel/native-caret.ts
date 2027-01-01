import type { EditorView } from "./pm.ts";

/** What the browser says is selected. */
interface NativeRange {
  readonly anchorNode?: Node | null;
  readonly anchorOffset?: number;
  readonly focusNode?: Node | null;
  readonly focusOffset?: number;
}

/** The parts of ProseMirror's view that know the browser's selection and the focus (not in its published types). */
interface NativeView {
  focused?: boolean;
  /** A button that is down on the text; nothing when the press was used for something else. */
  readonly input?: { readonly mouseDown?: unknown };
  domSelectionRange?(): NativeRange;
  readonly domObserver?: {
    readonly currentSelection: { eq(range: unknown): boolean };
    flush(): void;
    setCurSelection(): void;
    stop(): void;
    start(): void;
  };
}

/** The key code of a key press that an input method takes for itself. */
const IME_KEY = 229;

/**
 * Before a word is composed over cells the browser's own caret goes to `pos`, and the editor's selection stays what it
 * is. Chromium looks at its selection when a composition begins; if that changes then, it lets go after the first letter
 * and starts again behind it ("hhello"). The key comes in time, and may as well compose nothing.
 */
export function caretForIme(view: EditorView, event: KeyboardEvent, pos: number): void {
  const { domObserver } = view as EditorView & NativeView;
  if (event.keyCode !== IME_KEY || view.composing || !domObserver) return;
  const { node, offset } = view.domAtPos(pos, 1);
  domObserver.stop();
  (view.root as Document).getSelection()?.collapse(node, offset); // as-ok: a shadow root has it too where it can be chosen
  domObserver.setCurSelection();
  domObserver.start();
}

/** Nothing is selected and the caret is before the first letter: where a browser puts it in a text that gets the focus. */
function atVeryStart(dom: HTMLElement, range: NativeRange | undefined): boolean {
  let node = range?.anchorNode;
  if (!node || node !== range?.focusNode || range.anchorOffset || range.focusOffset) return false;
  while (node && node !== dom) {
    const before: ChildNode | null = node.previousSibling;
    // A checkbox or another control in front of the text is not a place for a caret.
    if (
      before &&
      !(before instanceof HTMLElement && before.getAttribute("contenteditable") === "false")
    )
      return false;
    node = before ?? node.parentNode;
  }
  return node === dom;
}

/**
 * Read the browser's caret before a key is handled (EC-SEL-21). The browser moves the caret at once (End, a click, a
 * programmatic selection) and reports it later, in `selectionchange`; a key that arrives in between would act where the
 * caret was: End and Enter in quick succession split the paragraph at its start. Costs one comparison per key when
 * nothing moved. A composition owns the selection, so its keys are left alone.
 *
 * The key is met on the window while the editor has the focus: the column resize and the open menus listen on the
 * document, ahead of the view, and ask the editor where the caret is.
 *
 * 20 ms after the focus ProseMirror puts its own caret back if the browser's is elsewhere (a browser may put it at the
 * start on focus). A key pressed in that time and not reported yet was undone by it. The same check is made here
 * instead, and once a key was pressed it takes the browser's caret. So does a focus that comes from a press: on a slow
 * page the second press of a double click has selected its word before the check runs.
 *
 * On a slow page 20 ms are also too long: the browser reports its caret at the start first, and that was taken for a
 * choice (EC-SEL-34: a panel closed with `Esc`, and the words that were selected no longer were). So a focus given by
 * a script puts the selection back as soon as that script is done, if the caret is where only the browser puts it.
 */
export function nativeCaretEvents(): {
  keydown(view: EditorView): boolean;
  blur(view: EditorView): boolean;
  focus(view: EditorView): boolean;
} {
  let keys = 0;
  const flush = (view: EditorView): void => {
    if (!view.composing) (view as EditorView & NativeView).domObserver?.flush();
  };
  const keydown = (view: EditorView): boolean => {
    keys++;
    flush(view);
    return false; // the key itself is handled as usual
  };
  let unlisten: (() => void) | null = null;
  const listen = (view: EditorView): void => {
    unlisten?.();
    const win = view.dom.ownerDocument.defaultView;
    const onKey = (event: Event): void => {
      if (view.isDestroyed) unlisten?.();
      else if (event.composedPath().includes(view.dom)) keydown(view);
    };
    win?.addEventListener("keydown", onKey, true);
    unlisten = () => win?.removeEventListener("keydown", onKey, true);
  };
  return {
    keydown,
    blur() {
      unlisten?.();
      return false;
    },
    focus(v) {
      listen(v);
      const view = v as EditorView & NativeView;
      const { domObserver } = view;
      if (view.focused !== false || !domObserver || !view.domSelectionRange) return false;
      // What ProseMirror does on focus; told that it is done, it starts no check of its own.
      domObserver.stop();
      view.dom.classList.add("ProseMirror-focused");
      domObserver.start();
      view.focused = true;
      const before = view.input?.mouseDown ? -1 : keys; // a press counts as a key
      const moved = (): boolean =>
        !view.isDestroyed &&
        view.hasFocus() &&
        !domObserver.currentSelection.eq(view.domSelectionRange?.());
      queueMicrotask(() => {
        if (keys === before && moved() && atVeryStart(view.dom, view.domSelectionRange?.()))
          view.focus();
      });
      setTimeout(() => {
        if (!moved()) return;
        if (keys !== before) flush(view);
        else view.focus(); // already there: this only writes the caret
      }, 20);
      return false;
    },
  };
}
