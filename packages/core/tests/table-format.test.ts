// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createContentEngine, createEditor, type JSONObject } from "../src/index.ts";

type Spec = {
  content?: string;
  isolating?: boolean;
  attrs?: Record<string, { default?: unknown }>;
  tableRole?: string;
};

// Tables are stored, copied and shared in this shape since the first documents. A page open in an older version sends
// steps made for it, so a change here needs a migration and a new schema version.
describe("EC-TBL-33 · the stored shape of a table never changes by accident", () => {
  it("node names, content rules, roles and attribute defaults", () => {
    const editor = createEditor({ preset: "blocks" });
    const spec = (name: string): unknown => {
      const s = editor.tiptap.schema.nodes[name]?.spec as Spec; // as-ok: the parts of a node spec this test reads
      return {
        content: s.content,
        isolating: s.isolating,
        role: s.tableRole,
        attrs: Object.fromEntries(Object.entries(s.attrs ?? {}).map(([k, a]) => [k, a.default])),
      };
    };
    const cell = {
      content:
        "(paragraph | heading | blockquote | bulletList | orderedList | taskList | codeBlock | callout | divider | mathBlock | island | image | video | audio | file)+",
      isolating: true,
      attrs: { colspan: 1, rowspan: 1, colwidth: null, align: null, background: null },
    };
    expect(spec("table")).toMatchObject({
      content: "tableRow+",
      isolating: true,
      role: "table",
      attrs: { id: null, dir: null },
    });
    expect(spec("tableRow")).toMatchObject({
      content: "(tableCell | tableHeader)*",
      role: "row",
      attrs: {},
    });
    expect(spec("tableCell")).toEqual({ ...cell, role: "cell" });
    expect(spec("tableHeader")).toEqual({ ...cell, role: "header_cell" });
    editor.destroy();
  });

  it("merged cells, widths, alignment and colors come back from HTML as they went", () => {
    const engine = createContentEngine({ preset: "blocks" });
    const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
    const cell = (text: string, attrs: JSONObject) => ({
      type: "tableCell",
      attrs,
      content: [p(text)],
    });
    const doc: JSONObject = {
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                cell("a", { colspan: 2, colwidth: [100, 120] }),
                cell("b", { rowspan: 2, align: "center" }),
              ],
            },
            {
              type: "tableRow",
              content: [cell("c", { background: "blue" }), cell("d", { align: "right" })],
            },
          ],
        },
      ],
    };
    const first = engine.load(doc, "json").json;
    const again = engine.load(engine.toHTML(first), "html").json;
    const cells = (json: unknown): unknown[] => {
      const out: unknown[] = [];
      JSON.stringify(json, (_k, v: { type?: string; attrs?: unknown } | null) => {
        if (v?.type === "tableCell") out.push(v.attrs);
        return v;
      });
      return out;
    };
    expect(cells(first)).toHaveLength(4);
    expect(cells(again)).toEqual(cells(first));
  });
});
