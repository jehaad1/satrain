// @vitest-environment jsdom
import { createEditor } from "@satrain/core";
import { describe, expect, it } from "vitest";
import { columnAround, sharesWith } from "../src/blocks/column-actions.tsx";
import { splitAt } from "../src/geometry/column-resize.ts";

const sum = (widths: readonly number[] | null): number => (widths ?? []).reduce((a, b) => a + b, 0);

describe("EC-CON-18 the line between two columns", () => {
  it("is held at a quarter, a third and the middle, and goes free with Alt", () => {
    expect(splitAt(297, 600)).toBe(300);
    expect(splitAt(203, 600)).toBe(200);
    expect(splitAt(448, 600)).toBe(450);
    expect(splitAt(297, 600, true)).toBe(297);
    expect(splitAt(250, 600)).toBe(250);
  });
  it("EC-CON-11 stops before a column is too narrow to read, also in a pair with little room", () => {
    const least = splitAt(-50, 600);
    expect(least).toBeGreaterThan(40);
    expect(splitAt(900, 600)).toBe(600 - least);
    expect(splitAt(0, 90)).toBe(30);
    expect(splitAt(90, 90)).toBe(60);
  });
});

describe("EC-CON-19 wider and narrower by the menu", () => {
  it("the others give and take in proportion, and the row stays full", () => {
    const wider = sharesWith([1, 1, 1], 0, 0.15);
    expect(wider?.[0]).toBeCloseTo(1.15);
    expect(wider?.[1]).toBeCloseTo(0.925);
    expect(sum(wider)).toBeCloseTo(3);
    expect(sum(sharesWith([1.4, 0.8, 0.8], 2, -0.15))).toBeCloseTo(3);
  });
  it("there is no step when a column would get too narrow", () => {
    expect(sharesWith([1.6, 0.4], 0, 0.15)).toBeNull();
    expect(sharesWith([1.6, 0.4], 1, -0.15)).toBeNull();
  });
  it("finds the innermost row of columns and the column in it, with shares around 1", () => {
    const text = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });
    const editor = createEditor({
      preset: "blocks",
      content: {
        type: "doc",
        content: [
          {
            type: "columns",
            content: [
              { type: "column", attrs: { width: 3 }, content: [text("a")] },
              { type: "column", attrs: { width: 1 }, content: [text("b")] },
            ],
          },
          text("out"),
        ],
      },
    });
    editor.mount(document.createElement("div"));
    const at = (t: string) =>
      editor.blocks.list().find((b) => b.type === "paragraph" && b.text === t);
    const pos = (t: string): number => {
      let found = -1;
      editor.tiptap.state.doc.descendants((n, p) => {
        if (n.type.name === "paragraph" && n.textContent === t) found = p;
      });
      return found;
    };
    expect(at("b")).toBeDefined();
    expect(columnAround(editor, pos("b"))).toMatchObject({
      pos: 0,
      index: 1,
      count: 2,
      widths: [1.5, 0.5],
    });
    expect(columnAround(editor, 0)).toMatchObject({ index: 1 });
    expect(columnAround(editor, pos("out"))).toBeNull();
    editor.destroy();
  });
});
