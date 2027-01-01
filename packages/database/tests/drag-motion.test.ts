// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { type Motion, slideMs, springAt, springFrames } from "../src/ui/drag/motion.ts";

const from: Motion = { x: 240, y: -60, vx: 0, vy: 0 };

describe("EC-DBX-135 the slide of what makes room", () => {
  it("starts where the item was, comes to rest at its place and never swings past it", () => {
    expect(springAt(from, 0, 400)).toEqual(from);
    const way = Array.from({ length: 41 }, (_, i) => springAt(from, i * 10, 400).x);
    way.forEach((x, i) => {
      expect(x).toBeGreaterThanOrEqual(0);
      if (i > 0) expect(x).toBeLessThan(way[i - 1] ?? 0);
    });
    expect(way.at(-1)).toBeLessThan(0.5);
  });

  it("sets off gently: the first frame is a small step of the way", () => {
    expect(240 - springAt(from, 16, 400).x).toBeLessThan(24);
  });

  it("goes on from the speed it had when it is turned around half way", () => {
    const half = springAt(from, 90, 400);
    const step = 0.01;
    const measured = (springAt(from, 90 + step, 400).x - half.x) / step;
    expect(half.vx).toBeCloseTo(measured, 2);
    // Sent back to where it came from: for a moment it still moves on the way it was going.
    const back = springAt({ ...half, x: half.x - 240 }, 0.5, 400);
    expect(back.x).toBeLessThan(half.x - 240);
  });

  it("ends exactly on the goal", () => {
    expect(springFrames(from, 400, { x: 10, y: 20 }).at(-1)).toEqual({
      translate: "10.00px 20.00px",
    });
  });

  it("lasts as long in a small build, where 240ms is written .24s, and not at all with less motion", () => {
    const lasts = (value: string): number => {
      const el = document.createElement("div");
      el.style.setProperty("--satrain-duration-slow", value);
      document.body.append(el);
      return Math.round(slideMs(el));
    };
    expect(lasts("240ms")).toBe(384);
    expect(lasts(".24s")).toBe(384);
    expect(lasts("0.01ms")).toBe(0);
    expect(lasts(".00001s")).toBe(0);
    expect(lasts("0s")).toBe(0);
  });
});
