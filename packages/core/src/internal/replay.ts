import type { EditorView, Selection, Transaction } from "../kernel/index.ts";
import type { Held, Run } from "./hold.ts";
import { placeOf } from "./hold.ts";

/** Do what the browser does with a key that no rule takes. */
function native(doc: Document, e: KeyboardEvent): boolean {
  const erase = e.key === "Backspace" || e.key === "Delete";
  const way = erase
    ? e.key === "Delete"
      ? "forward"
      : "backward"
    : /^Arrow(.*)$/.exec(e.key)?.[1]?.toLowerCase();
  if (!way) return false;
  const line = way === "up" || way === "down";
  const to = way === "up" ? "backward" : way === "down" ? "forward" : way;
  // On a Mac ⌘ goes to the end of the line or the page; Option (Ctrl elsewhere) goes by words.
  const by = e.metaKey
    ? line
      ? "documentboundary"
      : "lineboundary"
    : e.altKey || e.ctrlKey
      ? line
        ? "paragraph"
        : "word"
      : line
        ? "line"
        : "character";
  const selection = doc.getSelection();
  if (erase && (by === "character" || !selection?.isCollapsed))
    return doc.execCommand(way === "forward" ? "forwardDelete" : "delete");
  selection?.modify(erase || e.shiftKey ? "extend" : "move", to, by);
  return erase ? doc.execCommand("delete") : true;
}

/** The field of a block (a formula) that has the focus. */
function fieldIn(view: EditorView): Element | null {
  const { activeElement } = view.root;
  return activeElement !== view.dom && view.dom.contains(activeElement) ? activeElement : null;
}

/** The key codes ProseMirror's own rules look at. */
// module-state-ok: immutable lookup
const CODES: Readonly<Record<string, number>> = {
  Backspace: 8,
  Enter: 0, // on a phone ProseMirror leaves this one for later, and what comes after it would be first
  Escape: 27,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  Delete: 46,
};

/** The press as it was: the browser's own event is spent, and counts as prevented for everybody who gets it again. */
const again = (e: KeyboardEvent): KeyboardEvent =>
  new KeyboardEvent("keydown", {
    key: e.key,
    code: e.code,
    keyCode: CODES[e.key] ?? e.keyCode,
    shiftKey: e.shiftKey,
    altKey: e.altKey,
    ctrlKey: e.ctrlKey,
    metaKey: e.metaKey,
    bubbles: true,
    cancelable: true,
    composed: true,
  });

/** Press again, for everybody who listens: an open menu, the editor's rules, ProseMirror's, and then the browser's. */
async function press(view: EditorView, spent: KeyboardEvent): Promise<void> {
  const doc = view.dom.ownerDocument;
  const field = fieldIn(view);
  const what = again(spent);
  if (!(field ?? view.dom).dispatchEvent(what)) return;
  if (what.key.length > 1) {
    // The browser does it where the focus is, and that may be a field outside by now.
    const away = field || view.hasFocus() ? null : view.root.activeElement;
    if (away) view.focus();
    if (native(doc, what) && !field) await new Promise((done) => setTimeout(done, 20)); // it tells the editor in a moment
    if (away instanceof HTMLElement) away.focus();
  } else if (what.ctrlKey || what.metaKey) return;
  else if (field) doc.execCommand("insertText", false, what.key);
  else {
    const { from, to } = view.state.selection;
    const type = (): Transaction => view.state.tr.insertText(what.key).scrollIntoView();
    if (!view.someProp("handleTextInput", (f) => f(view, from, to, what.key, type)))
      view.dispatch(type());
  }
}

async function playRun(view: EditorView, held: Held, run: Run): Promise<void> {
  const { presses } = run;
  const go = (to: Selection): void => {
    // Another document may have been loaded meanwhile.
    if (to.$from.doc === view.state.doc) view.dispatch(view.state.tr.setSelection(to));
  };
  for (let next = presses.shift(); next; next = presses.shift()) {
    const { what, code } = next;
    await code;
    if (view.isDestroyed) return;
    held.pressing = true;
    if (run.place) {
      held.since = placeOf(view.state.selection);
      go(run.place());
      run.place = null;
    }
    if (typeof what === "function")
      what(held.since !== null && presses.length === 0, fieldIn(view) !== null);
    else await press(view, what);
    held.pressing = false;
    if (view.isDestroyed) return;
  }
  if (!held.since) return;
  if (fieldIn(view)) view.focus();
  held.pressing = true;
  go(held.since());
  held.pressing = false;
  held.since = null;
}

/** Press again all that was kept, in order; more may be added while it goes on. */
export async function play(view: EditorView, held: Held): Promise<void> {
  for (let run = held.runs[0]; run; run = held.runs[0]) {
    held.active = run;
    await playRun(view, held, run);
    held.active = null;
    if (view.isDestroyed) return;
    held.runs.shift();
  }
}
