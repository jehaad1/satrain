import { letterKey } from "./letter-key.ts";

/** Longer than this nobody types blindly, ms: from then on keys do what they always do. */
const PATIENCE = 10_000;

const FIELD = "input, textarea";

const pause = (): Promise<void> => new Promise((done) => setTimeout(done));

/** The element with the focus, also inside a shadow root. */
function focused(doc: Document): Element | null {
  let at = doc.activeElement;
  while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
  return at;
}

/** Press a key again. The browser types nothing for a press that a script made, so letters are put in by hand. */
function press(doc: Document, event: KeyboardEvent): void {
  const { key, code, shiftKey, altKey, ctrlKey, metaKey } = event;
  const again = new KeyboardEvent("keydown", {
    key,
    code,
    shiftKey,
    altKey,
    ctrlKey,
    metaKey,
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  const at = focused(doc) ?? doc.body;
  if (!at.dispatchEvent(again) || !at.matches(FIELD)) return;
  if (ctrlKey || metaKey) doc.execCommand(shiftKey || letterKey(event) === "y" ? "redo" : "undo");
  else if (key.length === 1) doc.execCommand("insertText", false, key);
  else if (key === "Backspace") doc.execCommand("delete");
}

/**
 * Keeps what is typed between the press that makes a row and the moment its name can be written, and puts it into the
 * name then: a store that answers late loses no letters. Returns what to call when no row comes after all.
 */
export function holdLetters(doc: Document): () => void {
  const held: KeyboardEvent[] = [];
  let open = true;
  let pressing = false;
  let typing = false;
  const end = (): void => {
    clearTimeout(late);
    doc.removeEventListener("keydown", onKey, true);
    doc.removeEventListener("focusin", onFocus, true);
    doc.removeEventListener("pointerdown", onPress, true);
  };
  const onKey = (e: KeyboardEvent): void => {
    if (!e.isTrusted || e.isComposing) return;
    if (e.ctrlKey || e.metaKey) {
      // Undo belongs after what still waits: before it, it would take back something else, or nothing.
      if (held.length === 0 || e.altKey || !/^[zy]$/.test(letterKey(e))) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      held.push(e);
      return;
    }
    if (!open) return;
    // Somebody writes in another field meanwhile: those letters are for that field.
    if (!typing && focused(doc)?.matches(FIELD)) return;
    // Meant for the name that is about to open: it opens and closes again, and the page keeps its caret where it was.
    if (e.key === "Escape") {
      held.splice(0, held.length, e);
      e.preventDefault();
      e.stopImmediatePropagation();
      open = false;
      return;
    }
    const letter = e.key.length === 1;
    if (!letter && !/^(Enter|Tab|Backspace)$/.test(e.key)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    // The key that made the row may still be down, and Enter or a space before any word means nothing.
    if (letter ? held.length > 0 || e.key !== " " : held.length > 0 && !e.repeat) held.push(e);
  };
  const onPress = (): void => {
    open = false;
    pressing = true;
    setTimeout(() => {
      pressing = false;
    });
  };
  const onFocus = (e: FocusEvent): void => {
    const at = e.composedPath()[0];
    if (typing || pressing || !(at instanceof Element) || !at.matches(FIELD)) return;
    typing = true;
    void type();
  };
  const type = async (): Promise<void> => {
    await pause(); // the field selects what it holds first
    for (let e = held.shift(); e; e = held.shift()) {
      press(doc, e);
      if (e.key.length !== 1) await pause();
    }
    end();
  };
  const late = setTimeout(() => {
    open = false;
  }, PATIENCE);
  doc.addEventListener("keydown", onKey, true);
  doc.addEventListener("focusin", onFocus, true);
  doc.addEventListener("pointerdown", onPress, true);
  return end;
}
