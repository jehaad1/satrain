import { describe, expect, it } from "vitest";
import type { Row } from "../src/model.ts";
import { rowNow } from "../src/ui/table/use-current-cell.ts";
import { carriedBy } from "../src/view/cell-range.ts";

const rows = (...ids: string[]): Row[] =>
  ids.map((id, order) => ({ id, order, createdAt: 0, updatedAt: 0, values: {} }));

describe("EC-DBX-109 a cell belongs to its row", () => {
  it("is found after a sort, after a row above it, and nearest first when a row stands in several groups", () => {
    const at = { row: 1, col: 0, id: "b" };
    expect(rowNow(rows("a", "b", "c"), at)).toBe(1);
    expect(rowNow(rows("new", "a", "b", "c"), at)).toBe(2);
    expect(rowNow(rows("b", "c", "a"), at)).toBe(0);
    expect(rowNow(rows("x", "y", "z", "b", "q", "b"), at)).toBe(3);
    expect(rowNow(rows("c", "a", "d", "e", "f", "b"), at)).toBe(5);
    expect(rowNow(rows("b"), { ...at, row: 40 })).toBe(0);
  });

  it("is nowhere when its row is gone, and is its number before anybody picked it", () => {
    expect(rowNow(rows("a", "c"), { row: 1, col: 0, id: "b" })).toBe(-1);
    expect(rowNow([], { row: 1, col: 0, id: "b" })).toBe(-1);
    expect(rowNow(rows("a", "c"), { row: 0, col: 0, id: null })).toBe(0);
  });

  it("keeps several selected cells only while their rows stay together", () => {
    const range = { top: 1, bottom: 2, left: 0, right: 0 };
    const before = rows("a", "b", "c", "d");
    expect(carriedBy(before, rows("a", "b", "c"), range, 0)).toBe(true);
    expect(carriedBy(before, rows("new", "a", "b", "c", "d"), range, 1)).toBe(true);
    expect(carriedBy(before, rows("a", "c", "b", "d"), range, 1)).toBe(false);
    expect(carriedBy(before, rows("a", "b", "new", "c"), range, 0)).toBe(false);
  });
});
