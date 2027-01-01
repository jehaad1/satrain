import type { SatrainEditor } from "../src/index.ts";

type Op = (e: SatrainEditor, rand: () => number) => void;
const pick = <T>(list: readonly T[], rand: () => number): T | undefined =>
  list[Math.floor(rand() * list.length)];
const blockAt = (e: SatrainEditor, rand: () => number, top = false) =>
  pick(
    e.blocks.list().filter((b) => !top || b.depth === 0),
    rand,
  );
const caret = (e: SatrainEditor, rand: () => number): void => {
  const size = e.tiptap.state.doc.content.size;
  e.selection.set(1 + Math.floor(rand() * Math.max(1, size - 1)));
};
/** As a menu does it: what a merge left broken is repaired first. */
const byName = (e: SatrainEditor, name: string): void =>
  void (e.commands as unknown as Record<string, () => boolean>)[name]?.(); // as-ok: by name
const run =
  (name: string, ...args: readonly unknown[]): Op =>
  (e, rand) => {
    caret(e, rand);
    (e.commands as unknown as Record<string, (...a: readonly unknown[]) => boolean>)[name]?.(
      ...args,
    ); // as-ok: by name
  };

/** Everything a person does to a page: words, blocks, lists, tables, sorting, undo. */
export const OPS: Readonly<Record<string, Op>> = {
  type: (e, rand) => {
    caret(e, rand);
    e.tiptap.commands.insertContent(pick(["word ", "مرحبا ", "x", "👩‍👩‍👧 "], rand) ?? "y");
  },
  type2: (e, rand) => OPS["type"]?.(e, rand),
  type3: (e, rand) => OPS["type"]?.(e, rand),
  erase: (e, rand) => {
    const size = e.tiptap.state.doc.content.size;
    const from = 1 + Math.floor(rand() * Math.max(1, size - 1));
    e.selection.set(from, Math.min(size - 1, from + 1 + Math.floor(rand() * 9)));
    e.tiptap.commands.deleteSelection();
  },
  enter: (e, rand) => {
    caret(e, rand);
    e.tiptap.commands.splitBlock();
  },
  join: run("joinBackward"),
  moveBlock: (e, rand) => {
    const [a, b] = [blockAt(e, rand), blockAt(e, rand)];
    if (a && b && a.id !== b.id)
      e.blocks.move(a.id, rand() < 0.5 ? { before: b.id } : { after: b.id });
  },
  moveTop: (e, rand) => {
    const [a, b] = [blockAt(e, rand, true), blockAt(e, rand, true)];
    if (a && b && a.id !== b.id) e.blocks.move(a.id, { after: b.id });
  },
  duplicate: (e, rand) => {
    const a = blockAt(e, rand, true);
    if (a && e.blocks.list().length < 60) e.blocks.duplicate(a.id);
  },
  remove: (e, rand) => {
    const a = blockAt(e, rand);
    if (a) e.blocks.remove(a.id);
  },
  heading: run("toggleHeading", { level: 2 }),
  bullets: run("toggleBulletList"),
  tasks: run("toggleTaskList"),
  indent: run("indentBlock"),
  sink: run("sinkListItem", "listItem"),
  lift: run("liftListItem", "listItem"),
  quote: run("toggleBlockquote"),
  callout: run("insertBlock", "callout"),
  toggle: run("insertToggle"),
  bold: (e, rand) => {
    caret(e, rand);
    const { from } = e.tiptap.state.selection;
    e.selection.set(from, Math.min(e.tiptap.state.doc.content.size - 1, from + 5));
    e.commands.toggleBold();
  },
  table: (e, rand) => {
    if (e.blocks.list({ type: "table" }).length > 1) return;
    run("insertTable", { rows: 2, cols: 2 })(e, rand);
  },
  row: run("addRowAfter"),
  column: run("addColumnAfter"),
  dropRow: run("deleteRow"),
  dropColumn: run("deleteColumn"),
  moveRow: run("moveRowDown"),
  header: run("toggleHeaderRow"),
  mergeCells: (e, rand) => {
    const cells: number[] = [];
    let table = -1;
    e.tiptap.state.doc.descendants((n, pos) => {
      if (n.type.name === "table" && table >= 0) return false;
      if (n.type.name === "table") table = pos;
      if (/^table(Cell|Header)$/.test(n.type.name)) cells.push(pos);
      return true;
    });
    const [anchorCell, headCell] = [pick(cells, rand), pick(cells, rand)];
    if (anchorCell === undefined || headCell === undefined) return;
    e.commands.setCellSelection({ anchorCell, headCell });
    byName(e, "mergeCells");
  },
  splitCell: run("splitCell"),
  sort: (e, rand) => {
    const list = pick(e.blocks.list({ type: ["bulletList", "taskList"] }), rand);
    if (list) e.blocks.sort(list.id);
  },
  undo: (e) => void e.commands.undo(),
  redo: (e) => void e.commands.redo(),
};

/** One random operation; its name, for the report of a failing seed. */
export function randomOp(e: SatrainEditor, rand: () => number): string {
  const name = pick(Object.keys(OPS), rand) ?? "type";
  OPS[name]?.(e, rand);
  return name;
}

/** What is wrong with a document that several people wrote, or `null`. */
export function flawOf(e: SatrainEditor): string | null {
  const { doc } = e.tiptap.state;
  try {
    doc.check();
  } catch (error) {
    return `invalid: ${String(error).slice(0, 200)}`;
  }
  const seen = new Set<string>();
  let twice: string | null = null;
  doc.descendants((node) => {
    const id: unknown = node.attrs["id"];
    if (id === null) twice = `a ${node.type.name} without an id`;
    if (typeof id !== "string") return;
    if (seen.has(id)) twice = `two blocks have the id ${id}`;
    seen.add(id);
  });
  return twice;
}
