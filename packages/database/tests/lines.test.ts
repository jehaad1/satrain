import { describe, expect, it } from "vitest";
import type { Field } from "../src/model.ts";
import { dragPlace } from "../src/view/drag-place.ts";
import { layLines, lineAt } from "../src/view/lines.ts";
import { fittingProps, propWidth } from "../src/view/list-columns.ts";

describe("EC-DBX-59 lines of cards", () => {
  it("every line is as tall as its tallest card, with a gap around each", () => {
    expect(layLines([10, 20, 30], 2, 4)).toEqual({ tops: [4, 28], heights: [20, 30], total: 62 });
    expect(layLines([], 3, 4)).toEqual({ tops: [], heights: [], total: 4 });
  });
  it("finds the line at a height", () => {
    const lines = layLines([10, 10, 10, 10], 1, 10);
    expect([-5, 0, 10, 29, 30, 49, 50, 1000].map((y) => lineAt(lines, y))).toEqual([
      0, 0, 0, 0, 1, 1, 2, 3,
    ]);
    expect(lineAt(layLines([], 1, 10), 50)).toBe(0);
  });
});

describe("EC-DBX-57 the place of an item while one is dragged", () => {
  it("closes the gap it left and opens one where it would land", () => {
    const at = (from: number, gap: number): number[] =>
      [0, 1, 2, 3].map((i) => dragPlace(i, { from, gap }));
    expect(at(0, 3)).toEqual([2, 0, 1, 3]);
    expect(at(3, 1)).toEqual([0, 2, 3, 1]);
    expect(at(1, 1)).toEqual([0, 1, 2, 3]);
    expect(at(1, 2)).toEqual([0, 1, 2, 3]);
  });
});

describe("EC-DBX-60 the properties of a list row", () => {
  const text = (id: string): Field => ({ id, name: id, type: "text" });
  it("are shown whole or not at all, in order, after what the name needs", () => {
    const fields = [text("a"), text("b"), text("c")];
    const one = propWidth(text("a")) + 16;
    expect(fittingProps(fields, 220 + one * 2).map((f) => f.id)).toEqual(["a", "b"]);
    expect(fittingProps(fields, 220 + one - 1)).toEqual([]);
  });
});
