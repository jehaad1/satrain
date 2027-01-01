// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { keepSelection } from "../src/engine.ts";
import { build, type SatrainEditor } from "../src/index.ts";
import { room } from "./sync-room.ts";

const press = (e: SatrainEditor, key: string): void => {
  const { view } = e.tiptap;
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  if (view.dom.dispatchEvent(event) && key.length === 1)
    view.dispatch(view.state.tr.insertText(key));
};
const lines = (e: SatrainEditor): string[] => e.blocks.list().map((b) => b.text);

describe("EC-SYN-53 · the block I am writing in is taken away by somebody else (OT)", () => {
  it("my next words begin a line of their own on every screen", async () => {
    const { editors, settle } = await room(
      build.doc(...["top", "mine", "below"].map((words) => build.p(build.text(words)))),
    );
    const [a, b] = editors;
    if (!a || !b) throw new Error("two editors expected");
    b.selection.set(b.tiptap.state.doc.child(0).nodeSize + 3);
    const mine = a.blocks.list()[1];
    if (mine) a.blocks.remove(mine.id);
    await settle();
    expect(lines(b)).toEqual(["top", "below"]);
    for (const letter of "delta") press(b, letter);
    await settle();
    expect(lines(a)).toEqual(["top", "delta", "below"]);
    expect(JSON.stringify(a.getJSON())).toBe(JSON.stringify(b.getJSON()));
    b.commands.undo();
    expect(lines(b)).toEqual(["top", "below"]);
  });
});

describe("EC-SYN-44 · somebody else writes the words around my caret again", () => {
  /** My caret is behind `behind`, and the line is replaced by `words` in one change, as Yjs brings an undo. */
  const caretAfter = async (line: string, behind: string, words: string): Promise<string> => {
    const { editors } = await room(build.doc(build.p(build.text(line)), build.p(build.text("x"))));
    const [a] = editors;
    if (!a) throw new Error("an editor expected");
    a.selection.set(1 + line.indexOf(behind) + behind.length);
    const { state } = a.tiptap;
    const tr = keepSelection(state.tr.insertText(words, 1, 1 + line.length), state);
    return tr.doc.textBetween(1, tr.selection.from);
  };

  it("two letters are enough to know the place in the same line", async () => {
    expect(await caretAfter("abcdXYefg", "XY", "XYcdefg")).toBe("XY");
  });

  it("one letter is enough where the order of the line says so", async () => {
    expect(await caretAfter("abcdXefg", "X", "cdaXbfg")).toBe("cdaX");
  });

  it.each([
    ["the letters stay in the old line", "laXBOBcdefg", "laBOB", "Xcdefg"],
    ["they are only in the new line", "laXcdefg", "la", "XBcdefg"],
  ])(
    "somebody writes right behind the caret, and a third person breaks the line before its letter: %s",
    async (_name, line, old, fresh) => {
      const { editors } = await room(build.doc(build.p(build.text(line))));
      const [a] = editors;
      if (!a) throw new Error("an editor expected");
      a.selection.set(4);
      const { state } = a.tiptap;
      const tr = state.tr.replaceWith(1, 1 + line.length, state.schema.text(old));
      tr.insert(
        tr.doc.content.size,
        state.schema.node("paragraph", null, state.schema.text(fresh)),
      );
      keepSelection(tr, state);
      const { $from } = tr.selection;
      expect($from.parent.textBetween(0, $from.parentOffset)).toBe("X");
      expect($from.parent.textContent).toBe(fresh);
    },
  );
});

describe("EC-SYN-87 · others change the table in which I selected a row", () => {
  const row = (...cells: string[]) =>
    build.node(
      "tableRow",
      {},
      ...cells.map((words) => build.node("tableCell", {}, build.p(build.text(words)))),
    );
  const page = build.doc(
    build.node("table", {}, row("a", "b"), row("c", "d")),
    build.p(build.text("below")),
  );

  it.each([
    ["from outside", keepSelection],
    ["from a plugin", (tr: Parameters<typeof keepSelection>[0]) => tr],
  ])(
    "a row that is longer than mine comes in %s, and the table is whole again",
    async (_, keep) => {
      const { editors } = await room(page);
      const [a] = editors;
      if (!a) throw new Error("an editor expected");
      const { state, view } = a.tiptap;
      const at = (words: string): number => {
        let found = -1;
        state.doc.descendants((node, pos) => {
          if (/^table(Cell|Header)$/.test(node.type.name) && node.textContent === words)
            found = pos;
        });
        return found;
      };
      interface Cells {
        readonly CellSelection: {
          rowSelection($from: unknown, $to: unknown): typeof state.selection;
        };
      }
      const cells = state.schema.nodes["table"]?.spec["satrainCells"] as Cells | undefined;
      if (!cells) throw new Error("the tools of the table expected");
      // From its end to its beginning, as a mouse does it.
      const [from, to] = [state.doc.resolve(at("d")), state.doc.resolve(at("c"))];
      view.dispatch(state.tr.setSelection(cells.CellSelection.rowSelection(from, to)));
      expect(a.tiptap.state.selection.constructor.name).toMatch(/CellSelection/);
      const before = a.tiptap.state;
      const first = before.doc.nodeAt(at("a"));
      if (!first) throw new Error("a cell expected");
      const tr = keep(before.tr.insert(at("a"), first), before);
      view.dispatch(tr.setMeta("addToHistory", false));
      const table = a.tiptap.state.doc.child(0);
      expect(table.children.map((row) => row.childCount)).toEqual([3, 3]);
      expect(a.getText()).toContain("below");
    },
  );
});
