import type { JSONObject, SatrainEditor } from "../src/index.ts";
import { build } from "../src/index.ts";

/** The block with exactly these words. */
export const blockWith = (e: SatrainEditor, words: string) => {
  const found = e.blocks.list().find((b) => b.text === words);
  if (!found) throw new Error(`no block says "${words}"`);
  return found;
};

/** So many letters before the caret, in its line. */
export function behindCaret(e: SatrainEditor, count: number): string {
  const { $head } = e.tiptap.state.selection;
  return $head.parent.textBetween(Math.max(0, $head.parentOffset - count), $head.parentOffset);
}

/** The place right behind these words. */
export function caretBehind(e: SatrainEditor, words: string): void {
  e.tiptap.state.doc.descendants((node, pos) => {
    const at = node.isText ? (node.text?.indexOf(words) ?? -1) : -1;
    if (at >= 0) e.selection.set(pos + at + words.length);
  });
}

/** The first line with nothing in it. */
export function caretInEmpty(e: SatrainEditor): void {
  let place = -1;
  e.tiptap.state.doc.descendants((node, pos) => {
    if (place < 0 && node.isTextblock && node.childCount === 0) place = pos + 1;
  });
  if (place < 0) throw new Error("no empty line");
  e.selection.set(place);
}

/** One change of the structure by Ada, after which Bob writes in the block it made, moved or changed. */
export interface UndoCase {
  readonly name: string;
  readonly change: (ada: SatrainEditor) => void;
  readonly caret: (bob: SatrainEditor) => void;
  /** The lines after Ada's undo. */
  readonly undone: readonly string[];
  /** And after her redo; the same words of Bob are in it, once. */
  readonly redone: readonly string[];
  /** The page begins with a table of two rows and columns: `1`, `2`, `3`, `4`. */
  readonly table?: boolean;
  /** Cells in each row after the undo. */
  readonly cells?: readonly number[];
}

const cell = (words: string) =>
  build.node("tableCell", {}, build.p(...(words ? [build.text(words)] : [])));
const table = () =>
  build.node(
    "table",
    {},
    build.node("tableRow", {}, cell("1"), cell("2")),
    build.node("tableRow", {}, cell("3"), cell("4")),
  );
/** The page of a case. */
export const pageOf = (one: UndoCase): JSONObject =>
  build.doc(
    ...(one.table ? [table()] : []),
    ...["one", "two words", "three"].map((words) => build.p(build.text(words))),
    build.ul(...["a", "b"].map((words) => [build.p(build.text(words))])),
  );
export const cellsOf = (e: SatrainEditor): number[] => {
  const out: number[] = [];
  e.tiptap.state.doc.descendants((node) => {
    if (node.type.name === "tableRow") out.push(node.childCount);
  });
  return out;
};

/** For a page with the lines `one`, `two words`, `three` and a list with `a` and `b`. */
export const UNDO_CASES: readonly UndoCase[] = [
  {
    name: "a new block",
    change: (a) =>
      void a.blocks.insert(
        { type: "heading", attrs: { level: 2 } },
        { after: blockWith(a, "one").id },
      ),
    caret: caretInEmpty,
    undone: ["one", "BOB", "two words", "three", "a", "b"],
    redone: ["one", "BOB", "two words", "three", "a", "b"],
  },
  {
    name: "a word he wrote into",
    change: (a) => {
      caretBehind(a, "one");
      a.tiptap.view.dispatch(a.tiptap.state.tr.insertText(" more"));
    },
    caret: (b) => caretBehind(b, "one mo"),
    undone: ["oneBOB", "two words", "three", "a", "b"],
    redone: ["one moBOBre", "two words", "three", "a", "b"],
  },
  {
    name: "a line that was split",
    change: (a) => {
      caretBehind(a, "two");
      a.tiptap.commands.splitBlock();
    },
    caret: (b) => caretBehind(b, "words"),
    undone: ["one", "two wordsBOB", "three", "a", "b"],
    redone: ["one", "two", " wordsBOB", "three", "a", "b"],
  },
  {
    name: "two lines that were joined",
    change: (a) => {
      caretBehind(a, "one");
      a.selection.set(a.tiptap.state.selection.from + 2);
      a.tiptap.commands.joinBackward();
    },
    caret: (b) => caretBehind(b, "words"),
    undone: ["one", "two wordsBOB", "three", "a", "b"],
    redone: ["onetwo wordsBOB", "three", "a", "b"],
  },
  {
    name: "a block that was moved",
    change: (a) =>
      void a.blocks.move(blockWith(a, "two words").id, { after: blockWith(a, "three").id }),
    caret: (b) => caretBehind(b, "two"),
    undone: ["one", "twoBOB words", "three", "a", "b"],
    redone: ["one", "three", "twoBOB words", "a", "b"],
  },
  {
    name: "a block that was made a toggle",
    change: (a) => {
      caretBehind(a, "three");
      a.commands.insertToggle();
    },
    caret: (b) => caretBehind(b, "three"),
    undone: ["one", "two words", "threeBOB", "a", "b"],
    redone: ["one", "two words", "threeBOB", "a", "b"],
  },
  {
    name: "an item that left its list",
    change: (a) => {
      caretBehind(a, "b");
      (a.commands as unknown as { liftListItem(type: string): boolean }).liftListItem("listItem"); // as-ok: by name
    },
    caret: (b) => caretBehind(b, "b"),
    undone: ["one", "two words", "three", "a", "bBOB"],
    redone: ["one", "two words", "three", "a", "bBOB"],
  },
  {
    name: "lines that were made a list",
    change: (a) => {
      caretBehind(a, "three");
      a.commands.toggleBulletList();
    },
    caret: (b) => caretBehind(b, "thr"),
    undone: ["one", "two words", "thrBOBee", "a", "b"],
    redone: ["one", "two words", "thrBOBee", "a", "b"],
  },
  {
    name: "a block that was deleted",
    change: (a) => void a.blocks.remove(blockWith(a, "three").id),
    caret: (b) => caretBehind(b, "two"),
    undone: ["one", "twoBOB words", "three", "a", "b"],
    redone: ["one", "twoBOB words", "a", "b"],
  },
  {
    name: "a new table",
    change: (a) => {
      caretBehind(a, "one");
      a.commands.insertTable({ rows: 2, cols: 2, withHeaderRow: false });
    },
    caret: caretInEmpty,
    undone: ["one", "BOB", "two words", "three", "a", "b"],
    redone: ["one", "BOB", "two words", "three", "a", "b"],
  },
  {
    name: "a new row",
    table: true,
    change: (a) => {
      caretBehind(a, "1");
      a.commands.addRowAfter();
    },
    caret: caretInEmpty,
    undone: ["1", "2", "BOB", "3", "4", "one", "two words", "three", "a", "b"],
    redone: ["1", "2", "BOB", "3", "4", "one", "two words", "three", "a", "b"],
    cells: [2, 2, 2],
  },
  {
    name: "a new column",
    table: true,
    change: (a) => {
      caretBehind(a, "1");
      a.commands.addColumnAfter();
    },
    caret: caretInEmpty,
    undone: ["1", "BOB", "2", "3", "4", "one", "two words", "three", "a", "b"],
    redone: ["1", "BOB", "2", "3", "4", "one", "two words", "three", "a", "b"],
    cells: [3, 3],
  },
  {
    name: "a row that was moved",
    table: true,
    change: (a) => {
      caretBehind(a, "1");
      a.commands.moveRowDown();
    },
    caret: (b) => caretBehind(b, "2"),
    undone: ["1", "2BOB", "3", "4", "one", "two words", "three", "a", "b"],
    redone: ["3", "4", "1", "2BOB", "one", "two words", "three", "a", "b"],
    cells: [2, 2],
  },
];

/** Lines with words in them, in order. */
export const linesWithWords = (e: SatrainEditor): string[] => {
  const out: string[] = [];
  e.tiptap.state.doc.descendants((node) => {
    if (!node.isTextblock) return true;
    if (node.textContent !== "") out.push(node.textContent);
    return false;
  });
  return out;
};

/** The page of the two cases below. */
export const plainPage = (): JSONObject => pageOf({ table: false } as UndoCase); // as-ok: only the table is read

/** A page with everything that holds other blocks: lists in lists, a table, a toggle, a callout. */
export const nestedPage = (): JSONObject => {
  const line = (words: string): JSONObject => build.p(build.text(words));
  return build.doc(
    line("first words"),
    build.ul([line("a"), build.ul([line("a one")], [line("a two")])], [line("b")]),
    build.node(
      "toggle",
      {},
      build.node("toggleSummary", {}, build.text("folded")),
      build.node("toggleContent", {}, line("inside"), build.ul([line("c")])),
    ),
    table(),
    build.node("callout", {}, line("noted")),
    line("last words"),
  );
};
