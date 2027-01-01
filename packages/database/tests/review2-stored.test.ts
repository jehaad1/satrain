// Stored cells and imported labels.
import { describe, expect, it } from "vitest";
import { computeFormulas, exportCsv, type Field, type Row } from "../src/index.ts";
import { readCell } from "../src/read-cell.ts";

const ctx = { locale: "en", now: 0 };
const D: Field = { id: "d", name: "D", type: "date" };
const F = { id: "f", name: "F", type: "formula", expression: 'prop("D")', resultType: "date" };
const row = (d: unknown): Row =>
  ({ id: "r", order: 1, values: { d }, createdAt: 0, updatedAt: 0 }) as unknown as Row;

describe("EC-SEC-18 a stored date that is no date is a fault of its cell, not of the page", () => {
  const starts: Record<string, unknown> = { number: 5, none: null, list: [], yes: true };
  for (const [name, start] of Object.entries(starts)) {
    it(`the page of formulas opens: ${name}`, () => {
      expect(() => computeFormulas([row({ start })], [D, F as Field], ctx)).not.toThrow();
    });
    it(`the file is written: ${name}`, () => {
      expect(() => exportCsv([D], [row({ start })], ctx)).not.toThrow();
    });
  }
});

describe("labels from a file", () => {
  const tags = {
    id: "t",
    name: "T",
    type: "multiSelect",
    options: [
      { id: "1", label: "a" },
      { id: "2", label: "b" },
    ],
  } as unknown as Field;
  it("many spaces before a comma do not lose the label", () => {
    expect(readCell(tags, `a${" ".repeat(12)}, b`, ctx)).toEqual(readCell(tags, "a , b", ctx));
  });
});
