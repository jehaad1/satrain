import type { SatrainEditor } from "@satrain/core";
import { flowOf } from "./flow-of.ts";

/**
 * Something reaches out of the text, and the text itself has all its room: the letters of a large title in the last line
 * are taller than that line. There is nothing to scroll to.
 */
function fits(body: HTMLElement): boolean {
  const text = [...body.children].findLast((e) => e.classList.contains("satrain-prose"));
  if (!(text instanceof HTMLElement)) return false;
  const under = Number.parseFloat(getComputedStyle(body).paddingBlockEnd) || 0;
  return text.offsetTop + text.offsetHeight + under <= body.clientHeight + 1; // geometry-ok: the body's own box
}

/**
 * The body of the editor scrolls when the host gives it less room than its text needs. As long as everything fits, the
 * page is what scrolls, and the body is marked (`data-flows`) so it is no scroller of its own: only then can the header
 * of a long table stay at the top of the page. It is marked in the first frame: a later change would cost the browser
 * its hold on what is on screen (scroll anchoring).
 */
export function watchPageFlow(editor: SatrainEditor, body: HTMLElement): () => void {
  if (typeof ResizeObserver === "undefined") return () => undefined;
  let resting: (() => void) | undefined;
  const look = (): void => {
    // Blocks on their way to a new place hang out of the text for a moment. That is no text that needs room: a bar to
    // scroll with would come and go (EC-DND-26). It is measured when they have arrived.
    const moving = flowOf(editor);
    if (moving?.running()) {
      resting ??= moving.onSettled(look);
      return;
    }
    resting?.();
    resting = undefined;
    const flows = body.scrollHeight <= body.clientHeight + 1 || fits(body); // geometry-ok: the body's own box
    if (flows === body.hasAttribute("data-flows")) return;
    body.toggleAttribute("data-flows", flows);
    // The line that made it too tall was written before the body could scroll to it.
    if (!flows && editor.isFocused) editor.tiptap.commands.scrollIntoView();
  };
  const sizes = new ResizeObserver(look);
  sizes.observe(body);
  if (body.firstElementChild) sizes.observe(body.firstElementChild);
  return () => {
    resting?.();
    sizes.disconnect();
  };
}
