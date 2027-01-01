import { useEffect, useRef } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { activeElementOf, eventPassesThrough } from "../geometry/dom-root.ts";

/** Longer than this nobody waits for a part, ms: what was typed goes where the caret is. */
const PATIENCE_MS = 3000;
/** Time for a part to take the focus after its shortcut, ms. */
const FOCUS_MS = 500;

/** The keys of a part that is still on its way. */
export interface Wants {
  /** Does this key belong to it? What is typed behind such a key waits as well. */
  readonly key: (event: KeyboardEvent) => boolean;
  /** It takes the focus when it opens, and what is typed is for its field. Otherwise the caret stays in the text. */
  readonly focus?: boolean;
  /** It follows the pointer: a pointer that came to rest before the part was there is shown to it. */
  readonly pointer?: boolean;
}

const pause = (ms = 0): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** Press a key again. The browser types nothing for a press that a script made, so letters are put in by hand. */
function press(root: HTMLElement, event: KeyboardEvent): void {
  const target = activeElementOf(root) ?? root;
  const again = new KeyboardEvent("keydown", {
    key: event.key,
    code: event.code,
    shiftKey: event.shiftKey,
    altKey: event.altKey,
    ctrlKey: event.ctrlKey,
    metaKey: event.metaKey,
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  if (!target.dispatchEvent(again) || event.ctrlKey || event.metaKey) return;
  if (event.key.length === 1) root.ownerDocument.execCommand("insertText", false, event.key);
  else if (event.key === "Backspace") root.ownerDocument.execCommand("delete");
}

/**
 * Stands where a part of the interface will be until its code is here, and keeps the keys that come too early: the
 * shortcut that opens it, Enter in a menu nobody sees yet, and whatever is typed behind them. When the part is there
 * they are pressed again, one after the other, so a fast typist and a slow line give the same as a fast one.
 */
export function HeldKeys({ wants }: { readonly wants: Wants }): null {
  const { rootRef } = useEditorContext();
  const latest = useRef(wants);
  latest.current = wants;
  useEffect(() => {
    const root = rootRef.current;
    const win = root?.ownerDocument.defaultView;
    if (!root || !win) return;
    const held: KeyboardEvent[] = [];
    let busy = false;
    let late: ReturnType<typeof setTimeout> | undefined;
    let last: PointerEvent | undefined;
    let path: EventTarget[] = [];
    const onMove = (e: PointerEvent): void => {
      last = e;
      path = e.composedPath();
    };
    // It is listened to until here: a move that comes before this turn is the newer one.
    const point = (): void => {
      win.removeEventListener("pointermove", onMove, true);
      // The event is its own init. Where it happened may be gone by now, or inside a shadow root.
      const target = path[0] as Element | undefined; // as-ok: a pointer is over an element
      if (last && target?.isConnected) target.dispatchEvent(new PointerEvent(last.type, last));
    };
    const onKey = (e: KeyboardEvent): void => {
      if (!e.isTrusted || e.isComposing) return;
      const waiting = busy || held.length > 0;
      if (!waiting && !eventPassesThrough(e, root)) return;
      const mine = latest.current.key(e);
      if (!mine && !waiting) return;
      // The browser's own shortcuts (reload, close) never wait.
      if (!mine && (e.ctrlKey || e.metaKey || /^(Shift|Alt|Control|Meta)$/.test(e.key))) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      held.push(e);
      late ??= setTimeout(replay, PATIENCE_MS);
    };
    const replay = async (): Promise<void> => {
      clearTimeout(late);
      if (busy) return;
      busy = true;
      const before = activeElementOf(root);
      let patience = FOCUS_MS;
      for (let e = held.shift(); e && root.isConnected; e = held.shift()) {
        const opens = e.ctrlKey || e.metaKey;
        if (latest.current.focus && !opens)
          for (; patience > 0 && activeElementOf(root) === before; patience -= 20) await pause(20);
        press(root, e);
        await pause();
      }
      win.removeEventListener("keydown", onKey, true);
    };
    win.addEventListener("keydown", onKey, true);
    if (latest.current.pointer) win.addEventListener("pointermove", onMove, true);
    return () => {
      setTimeout(point);
      // The part's own listeners are set in the same turn, after this.
      if (held.length > 0 && !busy) setTimeout(replay);
      else if (!busy) win.removeEventListener("keydown", onKey, true);
    };
  }, [rootRef]);
  return null;
}
