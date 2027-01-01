// @vitest-environment jsdom
import { outline } from "@satrain/testing";
import { afterEach, describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { TextSelection } from "../src/kernel/index.ts";

const T = build.text;
const p = (s: string): JSONObject => build.p(T(s));
const cell = (s: string): JSONObject => build.node("tableCell", {}, p(s));
const table = (...rows: string[][]): JSONObject =>
  build.node("table", {}, ...rows.map((r) => build.node("tableRow", {}, ...r.map(cell))));
const open: SatrainEditor[] = [];
function mk(...blocks: JSONObject[]): SatrainEditor {
  const el = document.createElement("div");
  document.body.append(el);
  const e = createEditor({ preset: "blocks", content: build.doc(...blocks) });
  e.mount(el);
  open.push(e);
  return e;
}
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});
/** Position right after the first occurrence of `needle` (or right before it). */
function at(e: SatrainEditor, needle: string, before = false): number {
  let found = -1;
  e.tiptap.state.doc.descendants((n, pos) => {
    if (found < 0 && n.isText && n.text?.includes(needle))
      found = pos + (n.text?.indexOf(needle) ?? 0) + (before ? 0 : needle.length);
  });
  return found;
}
const select = (e: SatrainEditor, anchor: number, head: number): void => {
  const { state, view } = e.tiptap;
  view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, anchor, head)));
};
const rows = (e: SatrainEditor): number[] => {
  const out: number[] = [];
  e.tiptap.state.doc.descendants((n) => {
    if (n.type.name === "tableRow") out.push(n.childCount);
  });
  return out;
};

describe("EC-SEL-08 a text range that crosses a table edge", () => {
  it("from a paragraph into a cell takes the whole table: typing never leaves a row short of cells", () => {
    const e = mk(p("Before text"), table(["c1", "c2"], ["c3", "c4"]), p("After"));
    select(e, at(e, "Before"), at(e, "c3"));
    const { from, to } = e.tiptap.state.selection;
    expect(e.tiptap.state.doc.textBetween(from, to, "|")).toContain("c4");
    e.commands.insertText("Z");
    expect(rows(e)).toEqual([]);
    // The paragraph after the table stays its own line.
    expect(e.getText()).toMatch(/^BeforeZ\n+After$/);
    expect(() => e.tiptap.state.doc.check()).not.toThrow();
  });
  it("from a cell to the paragraph after the table: the paragraph is never pulled into a cell", () => {
    const e = mk(p("x"), table(["c1", "c2"]), p("After words"));
    select(e, at(e, "c2", true), at(e, "After"));
    e.commands.deleteSelection();
    expect(outline(e)).not.toContain("words]]");
    expect(rows(e)).toEqual([]);
    expect(e.getText()).toMatch(/^x\n+ words$/);
  });
  it("backwards (head before the table, anchor in a cell) also takes the whole table", () => {
    const e = mk(p("Before text"), table(["c1", "c2"], ["c3", "c4"]), p("After"));
    select(e, at(e, "c2"), at(e, "Before"));
    const { from, to } = e.tiptap.state.selection;
    expect(e.tiptap.state.doc.textBetween(from, to, "|")).toMatch(/c1.*c4/);
  });
  it("from one cell to another, as the handles of a phone draw it, takes the cells: Backspace empties them", () => {
    for (const back of [false, true]) {
      const e = mk(table(["c1", "c2", "c3"], ["d1", "d2", "d3"]), p("After"));
      const [a, b] = [at(e, "c2", true) + 1, at(e, "d1")];
      select(e, back ? b : a, back ? a : b);
      expect(e.selection.table()).toMatchObject({ cellSelection: true, canMerge: true });
      e.commands.deleteSelection();
      expect(rows(e)).toEqual([3, 3]);
      expect(e.getText().trim().split(/\s+/)).toEqual(["c3", "d3", "After"]);
      e.commands.undo();
      expect(e.getText()).toContain("d2");
    }
  });
  it("leaves cell selections inside one table and ranges outside tables alone", () => {
    const e = mk(p("one"), p("two"), table(["c1", "c2"]));
    select(e, at(e, "one", true), at(e, "two"));
    expect(e.tiptap.state.selection.from).toBe(at(e, "one", true));
    expect(e.tiptap.state.selection.to).toBe(at(e, "two"));
    select(e, at(e, "c1", true), at(e, "c1"));
    expect(e.tiptap.state.selection.to).toBe(at(e, "c1"));
  });
});
