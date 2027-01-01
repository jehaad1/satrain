import { useCallback, useRef } from "react";

/** How long a surface takes to go: shorter than it took to come, so nobody waits for it. */
const LEAVE_MS = 110;

const still = (el: HTMLElement): boolean =>
  el.closest('[data-satrain-motion="reduce"]') !== null ||
  (el.ownerDocument.defaultView?.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);

/**
 * Put a picture of a surface that is about to be taken out of the page in its place: a copy without ids, names or focus
 * that takes no press, so the surface itself is gone at once for everything but the eye (it can open again in the same
 * moment, and nothing waits for the picture). `null` when nothing should move.
 */
export function pictureOf(el: HTMLElement): HTMLElement | null {
  const parent = el.parentElement;
  if (!parent || typeof el.animate !== "function" || still(el)) return null;
  const ghost = el.cloneNode(true) as HTMLElement; // as-ok: a clone has the type of its source
  // A copy starts at the top of its lists: what was scrolled is scrolled again once it is in the page.
  const copies = ghost.querySelectorAll("*");
  const scrolled = [...el.querySelectorAll("*")].flatMap((from, i) => {
    const to = from.scrollTop > 0 ? copies[i] : undefined;
    return to ? [{ to, top: from.scrollTop }] : [];
  });
  for (const node of [ghost, ...ghost.querySelectorAll<HTMLElement>("*")]) {
    node.style.animation = "none"; // in a copy, what brought it in would begin again
    for (const name of ["id", "role", "aria-label", "tabindex", "name", "data-tip"])
      node.removeAttribute(name);
  }
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");
  ghost.setAttribute("data-leaving", "");
  // The class stays (it is what it looks like), marked so that nobody takes the picture for the surface.
  parent.append(ghost);
  ghost.scrollTop = el.scrollTop;
  for (const { to, top } of scrolled) to.scrollTop = top;
  return ghost;
}

/**
 * Let a surface that is about to be taken out of the page fade instead of vanishing. Returns what takes the picture away
 * at once, for a surface that comes back meanwhile: it is never on the page twice. `flat`: it only fades (a backdrop would
 * show the edges of the window).
 */
export function leave(el: HTMLElement, flat = false): (() => void) | null {
  const ghost = pictureOf(el);
  if (!ghost) return null;
  const fade = ghost.animate([{ opacity: 1 }, { opacity: 0, ...(flat ? {} : { scale: 0.985 }) }], {
    duration: LEAVE_MS,
    easing: "ease-out",
    fill: "forwards",
  });
  const done = (): void => ghost.remove();
  fade.onfinish = done;
  return () => {
    fade.cancel();
    done(); // `oncancel` is told in a later frame, and the surface is back in this one
  };
}

/** A surface that comes back as a new element is never on the page beside the picture of what it was. */
export function takeAwayPictures(el: HTMLElement): void {
  for (const other of [...(el.parentElement?.children ?? [])])
    if (other.hasAttribute("data-leaving") && other.className === el.className) other.remove();
}

/**
 * A ref that says when its element is taken out of the page (while it is still there to be pictured). An element that has
 * not been on the screen yet has nothing to leave: strict mode takes a new one away and puts it back at once. What `gone`
 * returns takes its picture away, when the element comes back before that is over.
 */
export function useLeaving<T extends HTMLElement>(
  gone: (el: T) => (() => void) | null,
  also?: (el: T | null) => void,
): (el: T | null) => void {
  const now = useRef({ gone, also });
  now.current = { gone, also };
  const cancel = useRef<(() => void) | null>(null);
  const shown = useRef<{ readonly el: T; seen: boolean } | null>(null);
  return useCallback((el: T | null): void => {
    const last = shown.current;
    if (el) cancel.current?.();
    cancel.current = !el && last?.seen ? now.current.gone(last.el) : null;
    const next = el ? { el, seen: false } : null;
    shown.current = next;
    if (next)
      requestAnimationFrame(() => {
        next.seen = true;
      });
    now.current.also?.(el);
  }, []);
}
