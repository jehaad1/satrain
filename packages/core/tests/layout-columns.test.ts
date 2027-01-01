// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";

let editor: SatrainEditor | undefined;
afterEach(() => editor?.destroy());

const p = (text: string): JSONObject => ({ type: "paragraph", content: [{ type: "text", text }] });
const row = (...texts: string[]): JSONObject => ({
  type: "columns",
  content: texts.map((text) => ({ type: "column", content: [p(text)] })),
});

function open(...content: JSONObject[]): SatrainEditor {
  editor = createEditor({ preset: "blocks", content: { type: "doc", content } });
  editor.mount(document.createElement("div"));
  return editor;
}
/** The caret into the text `text`. */
function caret(e: SatrainEditor, text: string): void {
  e.tiptap.state.doc.descendants((node, pos) => {
    if (node.isText && node.text === text) e.tiptap.commands.setTextSelection(pos);
  });
}
/** The texts of the columns of the first row, and their widths. */
function columns(e: SatrainEditor): { texts: string[]; widths: unknown[] } | null {
  const first = e.tiptap.state.doc.children.find((n) => n.type.name === "columns");
  return first
    ? {
        texts: first.children.map((c) => c.textContent),
        widths: first.children.map((c) => c.attrs["width"]),
      }
    : null;
}
const caretColumn = (e: SatrainEditor): number => {
  const { $from } = e.tiptap.state.selection;
  for (let d = $from.depth; d > 0; d--)
    if ($from.node(d).type.name === "column") return $from.index(d - 1);
  return -1;
};

describe("EC-CON-17 two to five columns", () => {
  it.each([
    [undefined, 2],
    [3, 3],
    [4, 4],
    [5, 5],
    [1, 2],
    [9, 5],
  ])(
    "asked for %s, it makes %s, with the caret in the first and one step to undo",
    (count, made) => {
      const e = open({ type: "paragraph" });
      e.commands.insertColumns(count === undefined ? undefined : { count });
      expect(columns(e)?.texts).toHaveLength(made);
      expect(caretColumn(e)).toBe(0);
      e.commands.undo();
      expect(columns(e)).toBeNull();
    },
  );

  it("a column is added before and after the one with the caret, and no sixth", () => {
    const e = open(row("a", "b"));
    caret(e, "b");
    expect(e.commands.addLayoutColumn({ side: "start" })).toBe(true);
    expect(columns(e)?.texts).toEqual(["a", "", "b"]);
    expect(caretColumn(e)).toBe(1);
    caret(e, "b");
    e.commands.addLayoutColumn();
    expect(columns(e)?.texts).toEqual(["a", "", "b", ""]);
    expect(caretColumn(e)).toBe(3);
    e.commands.addLayoutColumn();
    expect(columns(e)?.texts).toHaveLength(5);
    expect(e.commands.addLayoutColumn()).toBe(false);
    expect(columns(e)?.texts).toHaveLength(5);
    e.commands.undo();
    expect(columns(e)?.texts).toHaveLength(4);
  });

  it("EC-CON-13 one of three goes, and the last two become plain blocks", () => {
    const e = open(row("a", "b", "c"));
    caret(e, "b");
    e.commands.removeLayoutColumn();
    expect(columns(e)?.texts).toEqual(["a", "c"]);
    caret(e, "a");
    e.commands.removeLayoutColumn();
    expect(columns(e)).toBeNull();
    expect(e.blocks.list({ depth: 0 }).map((b) => b.text)).toEqual(["c"]);
  });

  it("nothing happens outside columns", () => {
    const e = open(p("alone"));
    expect(e.commands.addLayoutColumn()).toBe(false);
    expect(e.commands.removeLayoutColumn()).toBe(false);
    expect(e.commands.equalizeLayoutColumns()).toBe(false);
  });
});

describe("EC-CON-18 widths of columns", () => {
  it("are written together, taken back in one step, and even widths leave no trace", () => {
    const e = open(row("a", "b", "c"));
    expect(e.commands.setLayoutColumnWidths({ pos: 0, widths: [1.5, 0.75, 0.75] })).toBe(true);
    expect(columns(e)?.widths).toEqual([1.5, 0.75, 0.75]);
    e.commands.undo();
    expect(columns(e)?.widths).toEqual([null, null, null]);
    e.commands.redo();
    caret(e, "b");
    e.commands.equalizeLayoutColumns();
    expect(columns(e)?.widths).toEqual([null, null, null]);
    expect(e.commands.setLayoutColumnWidths({ pos: 0, widths: [1.001, 0.999, 1] })).toBe(false);
  });

  it("refuses widths that are not for this row: another count, zero, not a number, another block", () => {
    const e = open(row("a", "b"), p("after"));
    const after = e.tiptap.state.doc.child(0).nodeSize;
    for (const [pos, widths] of [
      [0, [1, 1, 1]],
      [0, [0, 2]],
      [0, [Number.NaN, 1]],
      [after, [1.2, 0.8]],
    ] as const)
      expect(e.commands.setLayoutColumnWidths({ pos, widths })).toBe(false);
    expect(columns(e)?.widths).toEqual([null, null]);
  });
});
