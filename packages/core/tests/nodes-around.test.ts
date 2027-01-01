import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createEditor } from "../src/index.ts";
import { nodesAround } from "../src/internal/changed-ranges.ts";
import type { JSONObject } from "../src/internal/json.ts";
import type { ProseNode } from "../src/kernel/index.ts";
import { TableMap } from "../src/kernel/tables.ts";

const p = (text = ""): JSONObject => ({
  type: "paragraph",
  content: text ? [{ type: "text", text }] : [],
});
const cell = (content: JSONObject[], attrs: JSONObject = {}): JSONObject => ({
  type: "tableCell",
  attrs,
  content,
});
const table = (rows: number, columns: number, inside: JSONObject[] = [p("cell")]): JSONObject => ({
  type: "table",
  content: Array.from({ length: rows }, () => ({
    type: "tableRow",
    content: Array.from({ length: columns }, () => cell(inside)),
  })),
});
const item = (...content: JSONObject[]): JSONObject => ({ type: "listItem", content });
const PAGE: JSONObject = {
  type: "doc",
  content: [
    p("first"),
    table(2, 3),
    { type: "divider" },
    { type: "bulletList", content: [item(p("a"), table(2, 2)), item(p("b"))] },
    p(),
    { type: "blockquote", content: [p("said"), table(1, 2)] },
    table(3, 2),
    p("last"),
  ],
};

describe("nodesAround", () => {
  const editor = createEditor({ preset: "blocks", content: PAGE });
  const { doc } = editor.tiptap.state;

  it("visits what nodesBetween visits, in the same order, for every range", () => {
    const visited = (
      run: (visit: (node: ProseNode, pos: number) => boolean) => void,
      into: (node: ProseNode) => boolean,
    ): string[] => {
      const out: string[] = [];
      run((node, pos) => {
        out.push(`${pos} ${node.type.name}`);
        return into(node);
      });
      return out;
    };
    const all = (): boolean => true;
    const notTables = (node: ProseNode): boolean => node.type.name !== "table";
    for (let from = 0; from <= doc.content.size; from++)
      for (let to = from; to <= doc.content.size; to++) {
        const into = (from + to) % 2 === 0 ? all : notTables;
        const wanted = visited((visit) => doc.nodesBetween(from, to, visit), into);
        const found = visited((visit) => nodesAround(doc, from, to, visit), into);
        if (found.join() !== wanted.join())
          expect({ from, to, found }).toEqual({ from, to, found: wanted });
      }
  });
});

describe("EC-TBL-48 a table that a change left with a hole is whole again, wherever it is", () => {
  it("after any deletion, move or attribute, also several in one go", () => {
    const step = fc.record({
      kind: fc.constantFrom("delete", "span", "copy", "text"),
      at: fc.double({ min: 0, max: 1, noNaN: true }),
      to: fc.double({ min: 0, max: 1, noNaN: true }),
    });
    fc.assert(
      fc.property(
        fc.array(fc.array(step, { minLength: 1, maxLength: 3 }), { maxLength: 5 }),
        (turns) => {
          const e = createEditor({ preset: "blocks", content: PAGE });
          for (const turn of turns) {
            const { tr } = e.tiptap.state;
            for (const { kind, at, to } of turn) {
              const places: { pos: number; node: ProseNode }[] = [];
              tr.doc.descendants((node, pos) => {
                if (node.type.name === (kind === "text" ? "paragraph" : "tableCell"))
                  places.push({ pos, node });
              });
              const one = places[Math.floor(at * (places.length - 1))];
              if (!one) continue;
              if (kind === "delete") tr.delete(one.pos, one.pos + one.node.nodeSize);
              else if (kind === "span")
                tr.setNodeAttribute(one.pos, "colspan", 1 + Math.round(to * 3));
              else if (kind === "copy") tr.insert(one.pos, one.node);
              else tr.insertText("x", one.pos + 1);
            }
            e.tiptap.view.dispatch(tr);
            const { state } = e.tiptap;
            state.doc.descendants((node) => {
              if (node.type.name === "table") expect(TableMap.get(node).problems ?? []).toEqual([]);
            });
            state.doc.check();
          }
          e.destroy();
        },
      ),
      { numRuns: Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 100) },
    );
  });
});
