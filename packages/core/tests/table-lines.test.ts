// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";

const open: SatrainEditor[] = [];
function mk(content: JSONObject): SatrainEditor {
  const el = document.createElement("div");
  document.body.append(el);
  const e = createEditor({ preset: "blocks", content: build.doc(content, build.p()) });
  e.mount(el);
  open.push(e);
  return e;
}
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});

type Attrs = Record<string, unknown>;
/** `H:` marks a header cell. */
const grid = (
  rows: readonly (readonly string[])[],
  attrs: (r: number, c: number) => Attrs = () => ({}),
) =>
  ({
    type: "table",
    content: rows.map((row, r) => ({
      type: "tableRow",
      content: row.map((t, c) => ({
        type: t.startsWith("H:") ? "tableHeader" : "tableCell",
        attrs: attrs(r, c),
        content: [t.replace("H:", "") ? build.p(build.text(t.replace("H:", ""))) : build.p()],
      })),
    })),
  }) as unknown as JSONObject;
/** The table as it reads, with `H:` in front of header cells. */
const read = (e: SatrainEditor): string[][] => {
  const rows: string[][] = [];
  e.tiptap.state.doc.firstChild?.forEach((row) => {
    rows.push(row.children.map((c) => (c.type.name === "tableHeader" ? "H:" : "") + c.textContent));
  });
  return rows;
};
const attr = (e: SatrainEditor, name: string): unknown[][] =>
  (e.tiptap.state.doc.firstChild?.children ?? []).map((r) => r.children.map((c) => c.attrs[name]));

const HEAD = [
  ["H:a", "H:b"],
  ["1", "2"],
  ["3", "4"],
];

describe("EC-TBL-28 · the header row is the first row, the header column the first column", () => {
  it("a row added above the header row becomes the header row", () => {
    const e = mk(grid(HEAD));
    e.commands.selectTableLine({ tablePos: 0, axis: "row", index: 0 });
    e.commands.addRowBefore();
    expect(read(e)).toEqual([
      ["H:", "H:"],
      ["a", "b"],
      ["1", "2"],
      ["3", "4"],
    ]);
    e.commands.undo();
    expect(read(e)).toEqual(HEAD);
  });
  it("deleting the header row makes the next row the header row", () => {
    const e = mk(grid(HEAD));
    e.commands.selectTableLine({ tablePos: 0, axis: "row", index: 0 });
    e.commands.deleteRow();
    expect(read(e)).toEqual([
      ["H:1", "H:2"],
      ["3", "4"],
    ]);
  });
  it("moving the header row down leaves a header row on top", () => {
    const e = mk(grid(HEAD));
    e.commands.moveTableLine({ tablePos: 0, axis: "row", index: 0, to: 1 });
    expect(read(e)).toEqual([
      ["H:1", "H:2"],
      ["a", "b"],
      ["3", "4"],
    ]);
  });
  it("a column added before the header column becomes the header column", () => {
    const e = mk(
      grid([
        ["H:x", "1"],
        ["H:y", "2"],
      ]),
    );
    e.commands.selectTableLine({ tablePos: 0, axis: "column", index: 0 });
    e.commands.addColumnBefore();
    expect(read(e)).toEqual([
      ["H:", "x", "1"],
      ["H:", "y", "2"],
    ]);
  });
  it("with both, the corner stays a header and every new cell gets the kind of its place", () => {
    const e = mk(
      grid([
        ["H:", "H:a"],
        ["H:x", "1"],
      ]),
    );
    e.commands.insertTableLines({ tablePos: 0, axis: "row", at: 2, count: 2 });
    e.commands.insertTableLines({ tablePos: 0, axis: "column", at: 2, count: 1 });
    expect(read(e)).toEqual([
      ["H:", "H:a", "H:"],
      ["H:x", "1", ""],
      ["H:", "", ""],
      ["H:", "", ""],
    ]);
  });
});

describe("EC-TBL-29 · new lines look like their neighbors", () => {
  it("a new row keeps the alignment of each column", () => {
    const e = mk(grid(HEAD, (_r, c) => (c === 1 ? { align: "right" } : {})));
    e.commands.insertTableLines({ tablePos: 0, axis: "row", at: 3, count: 1 });
    expect(attr(e, "align")[3]).toEqual([null, "right"]);
  });
  it("a new column in a table with sized columns gets a size like the others", () => {
    const e = mk(grid(HEAD, (_r, c) => ({ colwidth: [c === 0 ? 100 : 200] })));
    e.commands.insertTableLines({ tablePos: 0, axis: "column", at: 2, count: 1 });
    expect(attr(e, "colwidth")[0]).toEqual([[100], [200], [150]]);
  });
  it("a new column in a table nobody sized stays automatic", () => {
    const e = mk(grid(HEAD));
    e.commands.insertTableLines({ tablePos: 0, axis: "column", at: 0, count: 1 });
    expect(attr(e, "colwidth")[0]).toEqual([null, null, null]);
  });
});

describe("EC-TBL-30 · several lines at once", () => {
  const rows = [["1"], ["2"], ["3"], ["4"]];
  const pick = (e: SatrainEditor, from: number, to: number): void => {
    const table = e.tiptap.state.doc.firstChild;
    const at = (row: number): number => {
      let pos = 1;
      for (let i = 0; i < row; i++) pos += table?.child(i).nodeSize ?? 0;
      return pos + 1;
    };
    e.commands.setCellSelection({ anchorCell: at(from), headCell: at(to) });
  };
  it("adding below two selected rows adds two rows, one undo step", () => {
    const e = mk(grid(rows));
    pick(e, 1, 2);
    e.commands.addRowAfter();
    expect(read(e)).toEqual([["1"], ["2"], ["3"], [""], [""], ["4"]]);
    e.commands.undo();
    expect(read(e)).toEqual(rows);
  });
  it("deleting takes every selected row and leaves the caret in the row that moved up", () => {
    const e = mk(grid(rows));
    pick(e, 1, 2);
    e.commands.deleteRow();
    expect(read(e)).toEqual([["1"], ["4"]]);
    expect(e.tiptap.state.selection.$from.parent.textContent).toBe("4");
  });
  it("deleting all rows deletes the table", () => {
    const e = mk(grid(rows));
    pick(e, 0, 3);
    e.commands.deleteRow();
    expect(e.tiptap.state.doc.firstChild?.type.name).toBe("paragraph");
  });
});

describe("EC-TBL-31 · duplicate, clear and size", () => {
  it("duplicates a row and a column with content and look, one undo step", () => {
    const e = mk(grid(HEAD, (r) => (r === 1 ? { background: "blue-bg" } : {})));
    e.commands.duplicateTableLine({ tablePos: 0, axis: "row", index: 1 });
    expect(read(e)).toEqual([HEAD[0], HEAD[1], HEAD[1], HEAD[2]]);
    expect(attr(e, "background")[2]).toEqual(["blue-bg", "blue-bg"]);
    e.commands.duplicateTableLine({ tablePos: 0, axis: "column", index: 0 });
    expect(read(e)[0]).toEqual(["H:a", "H:a", "H:b"]);
    e.commands.undo();
    e.commands.undo();
    expect(read(e)).toEqual(HEAD);
  });
  it("duplicating the header row leaves one header row", () => {
    const e = mk(grid(HEAD));
    e.commands.duplicateTableLine({ tablePos: 0, axis: "row", index: 0 });
    expect(read(e).slice(0, 2)).toEqual([
      ["H:a", "H:b"],
      ["a", "b"],
    ]);
  });
  it("clears the selected cells and keeps the cells", () => {
    const e = mk(grid(HEAD));
    e.commands.selectTableLine({ tablePos: 0, axis: "column", index: 0 });
    expect(e.commands.clearTableCells()).toBe(true);
    expect(read(e)).toEqual([
      ["H:", "H:b"],
      ["", "2"],
      ["", "4"],
    ]);
  });
  it("sizes every column in one step and resets them", () => {
    const e = mk(grid(HEAD));
    e.commands.setColumnWidths({ tablePos: 0, widths: [120, 20] });
    expect(attr(e, "colwidth")).toEqual([
      [[120], [40]],
      [[120], [40]],
      [[120], [40]],
    ]);
    const table = e.tiptap.view.dom.querySelector("table");
    expect(table?.style.width).toBe("160px");
    e.commands.undo();
    expect(attr(e, "colwidth")[0]).toEqual([null, null]);
    expect(table?.style.width).toBe("");
  });
});

describe("EC-TBL-38 · several lines at once", () => {
  const rows = [["H:h"], ["a"], ["b"], ["c"], ["d"], ["e"]];
  const column = (e: SatrainEditor) => read(e).map((r) => r[0]);

  it("two rows go down and up together, each time as one undo step", () => {
    const e = mk(grid(rows));
    const line = { tablePos: 0, axis: "row", index: 1, count: 2 } as const;
    expect(e.commands.moveTableLine({ ...line, to: 4 })).toBe(true);
    expect(column(e)).toEqual(["H:h", "c", "d", "a", "b", "e"]);
    e.commands.undo();
    expect(column(e)).toEqual(["H:h", "a", "b", "c", "d", "e"]);
    expect(e.commands.moveTableLine({ ...line, index: 4, to: 2 })).toBe(true);
    expect(column(e)).toEqual(["H:h", "a", "d", "e", "b", "c"]);
    expect(e.commands.moveTableLine({ ...line, count: 9, to: 0 })).toBe(false);
  });

  it("the keys move all selected rows, and they stay selected", () => {
    const e = mk(grid(rows));
    e.commands.selectTableLine({ tablePos: 0, axis: "row", index: 1, count: 2 });
    e.commands.moveRowDown();
    expect(column(e)).toEqual(["H:h", "c", "a", "b", "d", "e"]);
    expect(e.selection.table()).toMatchObject({ row: 2, selectedRows: 2 });
    e.commands.moveRowUp();
    expect(column(e)).toEqual(["H:h", "a", "b", "c", "d", "e"]);
  });

  it("columns are copied in their order, with one undo step", () => {
    const wide = [
      ["1", "2", "3"],
      ["4", "5", "6"],
    ];
    const e = mk(grid(wide));
    e.commands.duplicateTableLine({ tablePos: 0, axis: "column", index: 0, count: 2 });
    expect(read(e)).toEqual([
      ["1", "2", "1", "2", "3"],
      ["4", "5", "4", "5", "6"],
    ]);
    e.commands.undo();
    expect(read(e)).toEqual(wide);
  });
});
