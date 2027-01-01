import { describe, expect, it } from "vitest";
import { quietTableEditing, tableRepair } from "../src/features/table/repair.ts";
import { build, createContentEngine } from "../src/index.ts";
import { EditorState, type ProseNode } from "../src/kernel/index.ts";
import { CellSelection } from "../src/kernel/tables.ts";

const { schema } = createContentEngine({ preset: "blocks" }).compiled;
const row = (...words: readonly string[]) => ({
  type: "tableRow",
  content: words.map((word) => ({ type: "tableCell", content: [build.p(build.text(word))] })),
});
const page = (): ProseNode =>
  schema.nodeFromJSON(
    build.doc(build.p(build.text("top")), {
      type: "table",
      content: [row("a", "b", "c"), row("d", "e", "f"), row("g", "h", "i")],
    }),
  );
/** Where the cell with this word is. */
function cellOf(doc: ProseNode, word: string): number {
  let at = -1;
  doc.descendants((node, pos) => {
    if (/^table(Cell|Header)$/.test(node.type.name) && node.textContent === word) at = pos;
  });
  return at;
}
const chosen = (state: EditorState): string => {
  const words: string[] = [];
  if (state.selection instanceof CellSelection)
    state.selection.forEachCell((cell) => void words.push(cell.textContent));
  return words.join("");
};

/** The change of somebody else leaves the rows uneven until the repair, which comes right behind it. */
describe("EC-TBL-54 · cells are selected while somebody else makes the rows uneven", () => {
  for (const [what, from, to, left] of [
    ["the last row", "g", "i", "ghi"],
    ["a row, from its end", "i", "g", "ghi"],
    ["the last column", "c", "i", "cfi"],
    ["the whole table", "a", "i", "abcdefghi"],
  ] as const)
    for (const repaired of [false, true])
      it(`${what}${repaired ? ", and the table is repaired" : ""}`, () => {
        const doc = page();
        const plugins = repaired ? [tableRepair(), quietTableEditing()] : [quietTableEditing()];
        let state = EditorState.create({ doc, plugins });
        state = state.apply(
          state.tr.setSelection(CellSelection.create(doc, cellOf(doc, from), cellOf(doc, to))),
        );
        expect([...chosen(state)].sort().join("")).toBe(left);
        const { tr } = state;
        // One more cell in the first row.
        const cell = schema.nodes["tableCell"]?.createAndFill();
        if (!cell) throw new Error("no cell");
        tr.insert(cellOf(tr.doc, "b"), cell);
        expect(() => tr.selection).not.toThrow();
        state = state.apply(tr);
        expect(state.selection).toBeInstanceOf(CellSelection);
        // (A cell that came in between may push another one out of a selection that is as wide as the table was.)
        const sure = what.includes("row") ? left : `${from}${to}`;
        for (const word of sure) expect(chosen(state)).toContain(word);
      });
});
