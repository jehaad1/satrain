import { activeElementOf } from "../geometry/dom-root.ts";
import { pictureOf } from "../ui/leave.ts";

const FADE_MS = 110;
const FOLD_MS = 200;
const EASE = "cubic-bezier(0.2, 0, 0, 1)";

/**
 * Let a thread that is about to be taken out of its list go softly: a picture of it stands in its place and fades, and
 * what is under it moves up once instead of jumping. Returns what takes the picture away at once.
 */
export function foldAway(el: HTMLElement): (() => void) | null {
  const ghost = pictureOf(el);
  if (!ghost) return null;
  el.after(ghost);
  ghost.removeAttribute("data-thread");
  const block = el.offsetHeight; // geometry-ok: its own height, to fold it
  const { rowGap } = getComputedStyle(el.parentElement ?? el);
  const { paddingBlockStart, paddingBlockEnd } = getComputedStyle(el);
  const whole = {
    blockSize: `${block}px`,
    marginBlockEnd: "0px",
    paddingBlockStart,
    paddingBlockEnd,
    borderBlockStartWidth: getComputedStyle(el).borderBlockStartWidth,
  };
  ghost.style.overflow = "hidden";
  ghost.style.boxSizing = "border-box";
  ghost.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: FADE_MS,
    easing: "ease-out",
    fill: "forwards",
  });
  const fold = ghost.animate(
    [
      whole,
      {
        blockSize: "0px",
        // The gap that stood after it goes with it.
        marginBlockEnd: `-${Number.parseFloat(rowGap) || 0}px`,
        paddingBlockStart: "0px",
        paddingBlockEnd: "0px",
        borderBlockStartWidth: "0px",
      },
    ],
    { duration: FOLD_MS, easing: EASE, fill: "forwards" },
  );
  // The line over the next one goes when that is the first.
  const next = ghost.nextElementSibling;
  if (next && !el.previousElementSibling) {
    const { paddingBlockStart: room, borderBlockStartWidth: line } = getComputedStyle(next);
    if (Number.parseFloat(line) > 0)
      next.animate(
        [
          { paddingBlockStart: room, borderBlockStartWidth: line },
          { paddingBlockStart: "0px", borderBlockStartWidth: "0px", borderColor: "transparent" },
        ],
        { duration: FOLD_MS, easing: EASE },
      );
  }
  const done = (): void => ghost.remove();
  fold.onfinish = done;
  return () => {
    fold.cancel();
    done(); // `oncancel` is told in a later frame, and the thread is back in this one
  };
}

/** The focus was in a thread that goes: on to the one after it (or before), or to the tab, so the keys go on from there. */
export function passFocusOn(el: HTMLElement): void {
  if (!el.contains(activeElementOf(el))) return;
  const list = el.closest(".satrain-comments");
  const thread = [el.nextElementSibling, el.previousElementSibling].find((at) =>
    at?.hasAttribute("data-thread"),
  );
  // It is taken out of the page in this moment; the focus would be lost with it.
  queueMicrotask(() => {
    const to =
      thread?.querySelector<HTMLElement>("button") ??
      list?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
    to?.focus({ preventScroll: true });
  });
}
