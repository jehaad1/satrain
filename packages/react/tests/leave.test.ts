import { afterEach, describe, expect, it, vi } from "vitest";
import { foldAway } from "../src/comments/fold.ts";
import { leave } from "../src/ui/leave.ts";

/** An animation as browsers have it: `cancel()` tells about it in a later frame, never in the call. */
function animations(): { cancelled: number } {
  const seen = { cancelled: 0 };
  Element.prototype.animate = vi.fn(() => {
    const run = { onfinish: null, oncancel: null as null | (() => void) };
    return Object.assign(run, {
      cancel: () => {
        seen.cancelled++;
        requestAnimationFrame(() => run.oncancel?.());
      },
    }) as unknown as Animation; // as-ok: the parts of it that are used
  });
  return seen;
}

describe("EC-OVL-25 · a surface that comes back is never on the page beside the picture of itself", () => {
  const { animate } = Element.prototype;
  afterEach(() => {
    Element.prototype.animate = animate;
    document.body.replaceChildren();
  });

  for (const [name, away] of [
    ["a bar or a menu", leave],
    ["a thread in its list", foldAway],
  ] as const)
    it(`${name}: its picture is gone in the same moment, not a frame later`, () => {
      const seen = animations();
      const el = document.createElement("div");
      document.body.append(el);
      const back = away(el);
      expect(document.querySelectorAll("[data-leaving]")).toHaveLength(1);
      back?.();
      expect(seen.cancelled).toBe(1);
      expect(document.querySelectorAll("[data-leaving]")).toHaveLength(0);
    });
});
