// @vitest-environment jsdom
import { press, type } from "@satrain/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { closeHistory, type ProseNode, TextSelection } from "../src/kernel/index.ts";
import { CellSelection, cellAround, TableMap } from "../src/kernel/tables.ts";

const para = (s: string): JSONObject => build.p(build.text(s));

/** A page with words, a table of `rows` by `cols`, words, a small table and words. */
function page(rows: number, cols: number, long: readonly number[]): JSONObject {
  const table = (name: string, height: number, width: number): JSONObject =>
    build.node(
      "table",
      {},
      ...Array.from({ length: height }, (_, r) =>
        build.node(
          "tableRow",
          {},
          ...Array.from({ length: width }, (_, c) => {
            const word = `${name}${r}${c}`;
            const more = long.includes(r * width + c) ? [para(`${word}second`)] : [];
            return build.node(r === 0 ? "tableHeader" : "tableCell", {}, para(word), ...more);
          }),
        ),
      ),
    );
  return build.doc(
    para("before"),
    table("a", rows, cols),
    para("between"),
    table("b", 2, 2),
    para("after"),
  );
}

interface Cell {
  readonly pos: number;
  readonly text: string;
}
interface Table {
  readonly pos: number;
  readonly end: number;
  readonly width: number;
  readonly height: number;
  readonly cells: readonly Cell[];
}
function tablesOf(doc: ProseNode): Table[] {
  const out: Table[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "table") return true;
    const map = TableMap.get(node);
    expect(map.problems, "a row is short of cells, or cells lie over each other").toBeNull();
    const cells = [...new Set(map.map)].map((at) => ({
      pos: pos + 1 + at,
      text: node.nodeAt(at)?.textContent ?? "",
    }));
    out.push({ pos, end: pos + node.nodeSize, width: map.width, height: map.height, cells });
    return false;
  });
  return out;
}

/** Merge random ranges of cells, as a person does. */
function merge(e: SatrainEditor, ranges: readonly (readonly [number, number])[]): void {
  for (const [a, b] of ranges) {
    const cells = tablesOf(e.tiptap.state.doc)[0]?.cells ?? [];
    const anchorCell = cells[a % cells.length]?.pos;
    const headCell = cells[b % cells.length]?.pos;
    if (anchorCell === undefined || headCell === undefined) continue;
    e.commands.setCellSelection({ anchorCell, headCell });
    e.commands.mergeCells();
  }
}

const clipboard = (name: "cut" | "paste", text: string) => (e: SatrainEditor) => {
  const store = new Map([["text/plain", text]]);
  const clipboardData = {
    files: [],
    types: ["text/plain"],
    items: [],
    setData: (k: string, v: string) => void store.set(k, v),
    getData: (k: string) => store.get(k) ?? "",
    clearData: () => store.clear(),
  };
  const event = new Event(name, { bubbles: true, cancelable: true });
  e.tiptap.view.dom.dispatchEvent(Object.assign(event, { clipboardData }));
};

/** What a person does over a selection. */
const ACTIONS: Readonly<Record<string, (e: SatrainEditor) => void>> = {
  Backspace: (e) => void press(e, "Backspace"),
  Delete: (e) => void press(e, "Delete"),
  "Mod-Backspace": (e) => void press(e, "Backspace", { mod: true }),
  Enter: (e) => void press(e, "Enter"),
  "Shift-Enter": (e) => void press(e, "Enter", { shift: true }),
  Tab: (e) => void press(e, "Tab"),
  type: (e) => type(e, "Zoo"),
  cut: clipboard("cut", ""),
  paste: clipboard("paste", "Z"),
  deleteSelection: (e) => void e.commands.deleteSelection(),
  insertText: (e) => void e.commands.insertText("Zoo"),
  splitBlock: (e) => void e.tiptap.commands.splitBlock(),
};

/** The actions that leave nothing of what was in the selected cells. */
const EMPTIES: ReadonlySet<string> = new Set(
  "Backspace Delete Mod-Backspace type cut deleteSelection insertText".split(" "),
);

/** How the selection comes about: two ends of a drag (or a phone's handles), then keys that reach further. */
const REACH: Readonly<Record<string, (e: SatrainEditor) => void>> = {
  "Shift-Right": (e) => void press(e, "ArrowRight", { shift: true }),
  "Shift-Left": (e) => void press(e, "ArrowLeft", { shift: true }),
  "Shift-Down": (e) => void press(e, "ArrowDown", { shift: true }),
  "Shift-Up": (e) => void press(e, "ArrowUp", { shift: true }),
  "Mod-A": (e) => void press(e, "a", { mod: true }),
};

describe("EC-TBL-40 a selection over cells, however it was made", { timeout: 600_000 }, () => {
  it("takes cells or stays in one; Backspace, typing, cut and paste over it lose no other cell and keep every row whole", () => {
    fc.assert(
      fc.property(
        fc.record({
          rows: fc.integer({ min: 1, max: 4 }),
          cols: fc.integer({ min: 1, max: 4 }),
          long: fc.array(fc.nat(15), { maxLength: 3 }),
          merges: fc.array(fc.tuple(fc.nat(15), fc.nat(15)), { maxLength: 3 }),
          anchor: fc.nat(100_000),
          head: fc.nat(100_000),
          reach: fc.array(fc.constantFrom(...Object.keys(REACH)), { maxLength: 4 }),
          action: fc.constantFrom(...Object.keys(ACTIONS)),
        }),
        ({ rows, cols, long, merges, anchor, head, reach, action }) => {
          const el = document.createElement("div");
          document.body.append(el);
          const e = createEditor({ preset: "blocks", content: page(rows, cols, long) });
          e.mount(el);
          try {
            merge(e, merges);
            const { view } = e.tiptap;
            const size = view.state.doc.content.size;
            view.dispatch(
              view.state.tr.setSelection(
                TextSelection.between(
                  view.state.doc.resolve(anchor % size),
                  view.state.doc.resolve(head % size),
                ),
              ),
            );
            for (const key of reach) REACH[key]?.(e);

            const { doc, selection } = view.state;
            const before = tablesOf(doc);
            const { $from, $to } = selection;
            if (selection instanceof TextSelection)
              expect(
                cellAround($from)?.pos === cellAround($to)?.pos ||
                  before.some((t) => t.pos >= selection.from && t.pos < selection.to) ||
                  before.some((t) => t.end > selection.from && t.end <= selection.to) ||
                  before.some((t) => t.cells[0] && t.pos < selection.from && t.end > selection.to),
              ).toBe(true);
            const picked = new Set<number>();
            if (selection instanceof CellSelection)
              selection.forEachCell((_cell, pos) => void picked.add(pos));
            const touched = (c: Cell): boolean =>
              selection instanceof CellSelection
                ? picked.has(c.pos)
                : c.pos + (doc.nodeAt(c.pos)?.nodeSize ?? 0) > selection.from &&
                  c.pos < selection.to;
            // Whole rows and columns go with Backspace; a range from outside takes the whole table, and shows it so.
            const kept = before.flatMap((t) =>
              t.cells.filter((c) => !touched(c)).map((c) => c.text),
            );
            const partly = before.filter(
              (t) => t.cells.some((c) => touched(c)) && t.cells.some((c) => !touched(c)),
            );
            if (!(selection instanceof CellSelection) && partly.length > 0)
              expect(partly.length === 1 && cellAround($from)?.pos === cellAround($to)?.pos).toBe(
                true,
              );

            view.dispatch(closeHistory(view.state.tr)); // a person is not that quick after a merge
            ACTIONS[action]?.(e);
            view.state.doc.check();
            const after = tablesOf(view.state.doc);
            const texts = after.flatMap((t) => t.cells.map((c) => c.text));
            for (const text of kept.filter(Boolean))
              expect(texts.filter((x) => x === text)).toEqual([text]);
            if (
              selection instanceof CellSelection &&
              !selection.isRowSelection() &&
              !selection.isColSelection() &&
              action !== "Tab" // adds a row after the last cell
            )
              expect(after.map((t) => [t.height, t.width, t.cells.length])).toEqual(
                before.map((t) => [t.height, t.width, t.cells.length]),
              );
            if (action === "Tab" && view.state.selection instanceof CellSelection)
              expect(selection.eq(view.state.selection)).toBe(true); // moves on, or does nothing at all
            // The cells themselves: emptied by what deletes, and typed or pasted words stand in one of them.
            if (selection instanceof CellSelection && EMPTIES.has(action)) {
              const left = before.flatMap((t) => t.cells.filter((c) => touched(c)));
              const shown = left.filter((c) => c.text && texts.some((x) => x.includes(c.text)));
              expect(shown).toEqual([]);
              // The words stand in the first cell as it is read, whichever way the range was drawn.
              if (action === "type" || action === "insertText") {
                const cells = after.flatMap((t) => t.cells).sort((a, b) => a.pos - b.pos);
                expect(cells.filter((c) => c.text === "Zoo").map((c) => c.pos)).toEqual([
                  Math.min(...picked),
                ]);
              }
            }
            if (!view.state.doc.eq(doc)) {
              e.commands.undo();
              expect(view.state.doc.textBetween(0, view.state.doc.content.size, "|")).toBe(
                doc.textBetween(0, doc.content.size, "|"),
              );
              expect(tablesOf(view.state.doc).map((t) => t.cells.length)).toEqual(
                before.map((t) => t.cells.length),
              );
            }
          } finally {
            e.destroy();
            el.remove();
          }
        },
      ),
      { numRuns: Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 300) },
    );
  }, 120_000);
});
