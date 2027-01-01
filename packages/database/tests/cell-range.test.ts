import { describe, expect, it } from "vitest";
import type { Field, Row, View } from "../src/index.ts";
import {
  cellsIn,
  clearPatches,
  fillDownPatches,
  rangeOf,
  tileOver,
} from "../src/view/cell-range.ts";
import { startValues } from "../src/view/new-row.ts";
import { tsvToHtml } from "../src/view/paste.ts";

const fields: readonly Field[] = [
  { id: "name", name: "Name", type: "text" },
  { id: "n", name: "N", type: "number" },
  { id: "f", name: "F", type: "formula", expression: "1" } as Field,
  { id: "s", name: "S", type: "select", options: [{ id: "a", label: "A", color: "gray" }] },
  { id: "m", name: "M", type: "multiSelect", options: [] },
  { id: "done", name: "Done", type: "checkbox" },
];
const row = (id: string, values: Row["values"]): Row => ({
  id,
  order: 0,
  createdAt: 0,
  updatedAt: 0,
  values,
});
const rows = [row("1", { name: "a", n: 1 }), row("2", { name: "b" }), row("3", { n: 3 })];

describe("EC-DBX-53 · selected cells of the table", () => {
  it("is the block between two corners, in any direction", () => {
    const r = rangeOf({ row: 4, col: 1 }, { row: 2, col: 3 });
    expect(r).toEqual({ top: 2, bottom: 4, left: 1, right: 3 });
    expect(cellsIn(r)).toBe(9);
  });
  it("clearing changes only cells that hold something and can be written", () => {
    const out = clearPatches(rows, fields, { top: 0, bottom: 2, left: 0, right: 2 });
    expect(out.map((p) => p.patch)).toEqual([{ name: null, n: null }, { name: null }, { n: null }]);
  });
  it("fills down from the first row of the block; one row takes the row above; the first row has none", () => {
    const down = fillDownPatches(rows, fields, { top: 0, bottom: 2, left: 0, right: 1 });
    expect(down.map((p) => [p.row.id, p.patch])).toEqual([
      ["2", { name: "a", n: 1 }],
      ["3", { name: "a", n: 1 }],
    ]);
    const one = fillDownPatches(rows, fields, { top: 1, bottom: 1, left: 1, right: 2 });
    expect(one.map((p) => [p.row.id, p.patch])).toEqual([["2", { n: 1 }]]);
    expect(fillDownPatches(rows, fields, { top: 0, bottom: 0, left: 0, right: 0 })).toEqual([]);
  });
  it("one copied cell fills the block; lines repeat when they fit a whole number of times", () => {
    const block = { top: 0, bottom: 3, left: 0, right: 1 };
    expect(tileOver([["x"]], block, "")).toEqual(Array.from({ length: 4 }, () => ["x", "x"]));
    expect(
      tileOver(
        [
          ["1", "2"],
          ["3", "4"],
        ],
        block,
        "",
      ),
    ).toEqual([
      ["1", "2"],
      ["3", "4"],
      ["1", "2"],
      ["3", "4"],
    ]);
    const odd = [["1"], ["2"], ["3"]];
    expect(tileOver(odd, block, "")).toBe(odd);
  });
  it("copies as a table too, with nothing of a cell read as markup", () => {
    expect(tsvToHtml('a\t<b>&"\nc\t')).toBe(
      "<table><tbody><tr><td>a</td><td>&lt;b&gt;&amp;&quot;</td></tr><tr><td>c</td><td></td></tr></tbody></table>",
    );
  });
});

describe("EC-DBX-54 · a new row in a filtered view", () => {
  const view = (items: readonly unknown[], mode = "and"): View =>
    ({
      id: "v",
      name: "V",
      type: "table",
      visibleFields: [],
      filter: { kind: "group", mode, items },
    }) as never;
  const is = (field: string, op: string, value?: unknown) => ({
    kind: "condition",
    field,
    op,
    value,
  });
  it("starts with what the filter asks for, where that is clear", () => {
    expect(
      startValues(
        view([is("s", "is", "a"), is("m", "hasAll", ["x", "y"]), is("done", "checked")]),
        fields,
      ),
    ).toEqual({ s: "a", m: ["x", "y"], done: true });
    expect(startValues(view([is("m", "hasAny", ["x", "y"])]), fields)).toEqual({ m: ["x"] });
  });
  it("guesses nothing: other operators, computed fields, half-made conditions and either-or filters", () => {
    expect(
      startValues(
        view([
          is("s", "isNot", "a"),
          is("f", "is", "1"),
          is("s", "is", ""),
          is("done", "unchecked"),
        ]),
        fields,
      ),
    ).toEqual({});
    expect(startValues(view([is("s", "is", "a"), is("done", "checked")], "or"), fields)).toEqual(
      {},
    );
  });
});
