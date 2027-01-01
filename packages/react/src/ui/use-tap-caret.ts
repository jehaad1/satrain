import type { SatrainEditor } from "@satrain/core";
import { useEffect } from "react";
import { gapCaret } from "../geometry/gap-caret.ts";

/** A phone sets the caret this long (ms) after the tap at the latest. */
const LANDS_MS = 400;
/** A finger that moved less than this (px) between down and up rested. */
const REST = 10;
/** The phone looks at the finger's place once more this long (ms) after it was lifted at the latest. */
const LIFT_MS = 120;

interface Spot {
  readonly x: number;
  readonly y: number;
}
interface Range {
  readonly from: number;
  readonly to: number;
}

/**
 * A tap puts the caret in the line under the finger. iPhones move it to the edge of a word, and for some texts ("8:30 AM"
 * in a table) they take the start of the next block for that edge: the person would write in another cell.
 *
 * A finger that rests on a word marks that word. The page slides up for the keyboard while the finger is still down, and
 * when it is lifted an iPhone marks everything as far as the text that has come under it: the word stays the one marked.
 */
export function useTapCaret(editor: SatrainEditor, root: HTMLElement | null): void {
  useEffect(() => {
    if (!root) return;
    let finger = false;
    let tapped: { readonly from: number; readonly to: number; readonly at: number } | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    /** Where the finger that is down now went down, what it has marked, and whether it was just lifted from there. */
    let press: Spot | null = null;
    let marked: Range | null = null;
    let lifted = false;
    let lift: ReturnType<typeof setTimeout> | undefined;
    const letGo = (): void => {
      press = null;
      marked = null;
      lifted = false;
    };
    const forget = (): void => {
      tapped = null;
      letGo();
    };
    const down = (e: PointerEvent): void => {
      finger = e.pointerType === "touch";
      clearTimeout(lift);
      forget();
      if (finger && e.isPrimary) press = { x: e.clientX, y: e.clientY };
    };
    const up = (e: PointerEvent): void => {
      if (!press) return;
      const rested = Math.hypot(e.clientX - press.x, e.clientY - press.y) < REST;
      press = null;
      if (rested && marked) {
        lifted = true;
        lift = setTimeout(letGo, LIFT_MS);
      } else letGo();
    };
    const click = (e: MouseEvent): void => {
      if (!finger || !editor.isMounted || !editor.isEditable) return;
      const { view } = editor.tiptap;
      const gap = gapCaret(view, e.clientX, e.clientY);
      if (gap) {
        tapped = gap;
        clearTimeout(timer);
        timer = setTimeout(forget, LANDS_MS);
        return;
      }
      const hit = view.posAtCoords({ left: e.clientX, top: e.clientY });
      if (!hit) return;
      const $at = view.state.doc.resolve(hit.pos);
      const line = $at.parent.isTextblock ? view.nodeDOM($at.before()) : null;
      if (!line?.contains(e.target as Node | null)) return; // as-ok: the target of a click in a page is a node
      const rest = $at.parent.textBetween($at.parentOffset, $at.parent.content.size, " ", " ");
      const word = rest.search(/\s|$/);
      tapped = { from: $at.start(), to: $at.end(), at: hit.pos + word };
      clearTimeout(timer);
      timer = setTimeout(forget, LANDS_MS);
    };
    const landed = (): void => {
      const { from, to } = editor.selection.range();
      if (press && from !== to) marked = { from, to };
      if (lifted && marked && (from !== marked.from || to !== marked.to)) {
        const word = marked;
        letGo();
        queueMicrotask(() => editor.selection.set(word.from, word.to));
        return;
      }
      if (!tapped) return;
      if (from !== to || (from >= tapped.from && from <= tapped.to)) return;
      const { at } = tapped;
      forget();
      queueMicrotask(() => editor.selection.set(at, at)); // the change that brought us here ends first
    };
    root.addEventListener("pointerdown", down, true);
    root.addEventListener("pointerup", up, true);
    root.addEventListener("click", click);
    // Writing has begun: where the caret goes now is the text's own doing.
    root.addEventListener("keydown", forget, true);
    root.addEventListener("beforeinput", forget, true);
    const stop = editor.on("selectionChange", landed);
    return () => {
      clearTimeout(timer);
      clearTimeout(lift);
      root.removeEventListener("pointerdown", down, true);
      root.removeEventListener("pointerup", up, true);
      root.removeEventListener("click", click);
      root.removeEventListener("keydown", forget, true);
      root.removeEventListener("beforeinput", forget, true);
      stop();
    };
  }, [editor, root]);
}
