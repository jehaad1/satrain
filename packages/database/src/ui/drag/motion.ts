import { durationOf } from "@satrain/react";

/** Where something is off its place (px), and how fast it moves (px per ms). */
export interface Motion {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
}

/** A slide under way. */
export interface Slide {
  /** How far it still has to go and how fast it is, or `null` once it has arrived or was stopped. */
  readonly now: () => Motion | null;
  readonly stop: () => void;
}

/** A slide takes this much of the slow duration: a spring looks finished well before it is. */
const GLIDE = 1.6;
/** How tight the spring is: after `ms` it is a thousandth of the way from its goal. */
const TIGHT = 9;
/** One keyframe per frame of a common screen (ms). */
const STEP = 16;

/** Milliseconds a slide takes: next to nothing when the viewer asked for less motion. */
export const slideMs = (el: Element): number => durationOf(el) * GLIDE;

/**
 * A spring on its way home, `t` ms after it was let go at `from`. It starts with the speed it is given, so a slide that
 * is turned around half way bends into the new direction instead of starting again, and it never swings back and forth.
 */
export function springAt(from: Motion, t: number, ms: number): Motion {
  const w = TIGHT / ms;
  const fade = Math.exp(-w * t);
  const axis = (at: number, speed: number): readonly [number, number] => {
    const pull = speed + w * at;
    const off = at + pull * t;
    return [off * fade, (pull - w * off) * fade];
  };
  const [x, vx] = axis(from.x, from.vx);
  const [y, vy] = axis(from.y, from.vy);
  return { x, y, vx, vy };
}

/** The way home as keyframes, around `goal` (px). */
export function springFrames(
  from: Motion,
  ms: number,
  goal: { readonly x: number; readonly y: number } = { x: 0, y: 0 },
): Keyframe[] {
  const count = Math.max(1, Math.round(ms / STEP));
  return Array.from({ length: count + 1 }, (_, i) => {
    const at = i === count ? { x: 0, y: 0 } : springAt(from, (i / count) * ms, ms);
    return { translate: `${(goal.x + at.x).toFixed(2)}px ${(goal.y + at.y).toFixed(2)}px` };
  });
}

/** Move an element from where it was (`from`: how far off it starts) to where it is. */
export function slideFrom(el: Element, from: Motion, ms: number): Slide | null {
  if (ms < 1 || typeof el.animate !== "function") return null;
  const slide = el.animate(springFrames(from, ms), { duration: ms });
  return {
    now: () =>
      slide.playState === "running" ? springAt(from, Number(slide.currentTime ?? 0), ms) : null,
    stop: () => slide.cancel(),
  };
}
