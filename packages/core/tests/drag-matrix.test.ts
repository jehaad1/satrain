import { outline } from "@satrain/testing";
import { describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { landingAt, nextLanding, placeBlocks } from "../src/placement/index.ts";

/**
 * Every kind of block into every gap of every container, and home again (EC-DND-21, EC-DND-22). A person sees no schema:
 * a gap that refuses a block is written down in `REFUSED` with its reason, and a new kind of block has to get a row.
 */
const { p: para, text, ul, ol, callout, quote, toggle, columns, node } = build;
const p = (value: string): JSONObject => para(text(value));
const task = (checked: boolean, ...blocks: JSONObject[]): JSONObject =>
  node("taskItem", { checked }, ...blocks);
const tasks = (...items: JSONObject[]): JSONObject => node("taskList", {}, ...items);
const table = (...cells: JSONObject[]): JSONObject =>
  node("table", {}, node("tableRow", {}, ...cells.map((c) => node("tableCell", {}, c))));
const media = { src: "https://example.com/a", alt: "" };

/** One of each. `item`: the thing that is dragged is the first item of the list. */
const KINDS: Readonly<Record<string, JSONObject>> = {
  paragraph: p("MOVE"),
  "empty paragraph": para(),
  heading: node("heading", { level: 2 }, text("MOVE")),
  "bullet item": ul([p("MOVE"), ul([p("MORE")])]),
  "numbered item": ol([p("MOVE")]),
  "task item": tasks(task(true, p("MOVE"))),
  blockquote: quote(p("MOVE"), p("MORE")),
  callout: callout("info", p("MOVE")),
  toggle: toggle([text("MOVE")], p("MORE")),
  codeBlock: node("codeBlock", { language: "js" }, text("MOVE")),
  divider: node("divider", {}),
  table: table(p("MOVE"), p("MORE")),
  columns: columns([p("MOVE")], [p("MORE")]),
  mathBlock: node("mathBlock", { latex: "a+b" }),
  toc: node("toc", {}),
  pageBreak: node("pageBreak", {}),
  island: node("island", { doc: { type: "doc", content: [p("MOVE")] } }),
  database: node("database", { databaseId: "db1" }),
  image: node("image", media),
  video: node("video", { src: media.src }),
  audio: node("audio", { src: media.src }),
  file: node("file", { src: media.src, name: "a.pdf" }),
  embed: node("embed", { url: "https://youtu.be/dQw4w9WgXcQ", provider: "youtube" }),
  bookmark: node("bookmark", { url: media.src }),
};

/** Every container, with something before, between and after, and one inside another. */
const PAGE: readonly JSONObject[] = [
  p("one"),
  tasks(
    task(true, p("t1"), tasks(task(false, p("t1a")), task(true, p("t1b")))),
    task(false, p("t2")),
  ),
  p("two"),
  ul([p("b1"), ul([p("b1a"), ul([p("b1x")], [p("b1y")])])], [p("b2")]),
  ol([p("n1")], [p("n2"), p("n2 more")]),
  quote(p("q1"), ul([p("q2")], [p("q3")])),
  callout("info", p("c1"), p("c2")),
  toggle([text("title")], p("o1"), tasks(task(false, p("o2")), task(true, p("o3")))),
  columns([p("l1"), p("l2")], [ol([p("r1")], [p("r2")])]),
  table(p("cell"), ul([p("d1")], [p("d2")])),
  p("end"),
];

const NOT_IN_A_CELL = "a cell holds text, lists and media: this has no room or no editing there";
const NARROW = "columns inside a column are too narrow to read";
/** Kind, the box it does not go into, and why. Beside the box it always goes. */
const REFUSED: readonly (readonly [string, string, string])[] = [
  ["toggle", "tableCell", NOT_IN_A_CELL],
  ["table", "tableCell", NOT_IN_A_CELL],
  ["columns", "tableCell", NOT_IN_A_CELL],
  ["toc", "tableCell", NOT_IN_A_CELL],
  ["pageBreak", "tableCell", NOT_IN_A_CELL],
  ["database", "tableCell", NOT_IN_A_CELL],
  ["embed", "tableCell", NOT_IN_A_CELL],
  ["bookmark", "tableCell", NOT_IN_A_CELL],
  ["columns", "column", NARROW],
];

type Doc = SatrainEditor["tiptap"]["state"]["doc"];
const mk = (kind: JSONObject): SatrainEditor => {
  const e = createEditor({
    preset: "blocks",
    features: { toc: true, pageBreak: true, embed: true, island: true, database: true },
    content: build.doc(kind, ...PAGE),
  });
  // Open: what goes into a closed toggle is out of sight, and so not selected (a drag opens it).
  e.tiptap.state.doc.descendants((n, pos) => {
    if (n.type.name === "toggleSummary" && n.textContent === "title")
      e.commands.toggleOpen?.(pos + 1);
  });
  return e;
};
/** A bullet let go among numbers takes a number, and the other way round: it does not come home as it left. */
const changes = (kind: string): boolean => kind === "bullet item" || kind === "numbered item";
const isList = (name: string): boolean => /List$/.test(name);
/** The dragged thing: the first block of the page, or the item of a list. */
const idOf = (doc: Doc): string => {
  const first = doc.firstChild;
  const el = first && isList(first.type.name) ? first.firstChild : first;
  return String(el?.attrs["id"]);
};
const spanOf = (doc: Doc, id: string): { from: number; to: number } => {
  let span: { from: number; to: number } | null = null;
  doc.descendants((n, pos) => {
    if (n.attrs["id"] === id) span = { from: pos, to: pos + n.nodeSize };
    return span === null;
  });
  if (!span) throw new Error("the block is gone");
  return span;
};
/** Every gap a person can point at: between, before and after the blocks and items of every container. */
const gapsOf = (doc: Doc): { pos: number; box: string }[] => {
  const out: { pos: number; box: string }[] = [];
  for (let pos = 0; pos <= doc.content.size; pos++) {
    const $pos = doc.resolve(pos);
    const { parent } = $pos;
    const name = parent.type.name;
    if (parent.inlineContent || ["table", "tableRow", "columns", "toggle"].includes(name)) continue;
    if (/Item$/.test(name) && $pos.index() === 0) continue; // the first line of an item is the item
    // The box a gap between items belongs to is what the list stands in.
    out.push({ pos, box: isList(name) ? $pos.node(-1).type.name : name });
  }
  return out;
};
/** Without ids, and what the engine fills in. */
const shape = (doc: Doc): string =>
  JSON.stringify(doc.toJSON(), (key, value: unknown) => (key === "id" ? undefined : value));
/** The same with one kind of plain list. */
const shapeOfLists = (doc: Doc): string => outline({ ...doc.toJSON() }).replaceAll("ol[", "ul[");

describe("EC-DND-21 the drag matrix", () => {
  it("has a row for every kind of block there is", () => {
    const { nodes } = mk(p("x")).tiptap.schema;
    const blocks = Object.keys(nodes).filter(
      (n) => nodes[n]?.spec.group?.split(" ")[0] === "block",
    );
    const rows = Object.values(KINDS).map((k) => String(k["type"]));
    expect(blocks.filter((n) => !rows.includes(n))).toEqual([]);
  });

  for (const [kind, block] of Object.entries(KINDS))
    it(`${kind}: into every gap, one undo, one redo, and home`, () => {
      const e = mk(block);
      const { view } = e.tiptap;
      const same = changes(kind) ? shapeOfLists : shape;
      const before = e.tiptap.state.doc;
      const id = idOf(before);
      const wrong: string[] = [];
      const refused = new Set<string>();
      let drops = 0;
      for (const { pos, box } of gapsOf(before)) {
        const span = spanOf(before, id);
        if (pos > span.from && pos < span.to) continue;
        const say = (what: string): void => void wrong.push(`${what} at ${pos} in ${box}`);
        const at = landingAt(before, span, pos);
        if (!at) {
          refused.add(box);
          continue;
        }
        if (at.noop) continue;
        const tr = placeBlocks(e.tiptap.state, span, at);
        if (!tr) {
          say("nothing happened");
          continue;
        }
        view.dispatch(tr);
        drops++;
        const after = e.tiptap.state.doc;
        after.check();
        const now = spanOf(after, id);
        const { from, to } = e.tiptap.state.selection;
        if (from !== now.from || to !== now.to) say("not selected");
        // Home is what holds the block: for an item, what holds its list.
        const $now = after.resolve(now.from);
        const home = isList($now.parent.type.name) ? $now.node(-1) : $now.parent;
        if (home.type.name !== box) say(`in ${home.type.name}`);
        e.commands.undo();
        if (!e.tiptap.state.doc.eq(before)) say("one undo is not the page before");
        e.commands.redo();
        if (!e.tiptap.state.doc.eq(after)) say("one redo is not the page after");
        // Taken out again: the halves of a list are one list.
        const home2 = landingAt(after, spanOf(after, id), 0);
        const back = home2 && placeBlocks(e.tiptap.state, spanOf(after, id), home2);
        if (!back) say("no way home");
        else if (same(back.doc) !== same(before))
          say(`home is another page: ${outline({ ...back.doc.toJSON() })}`);
        e.commands.undo();
        if (!e.tiptap.state.doc.eq(before)) throw new Error(`undo at ${pos}`);
      }
      expect(wrong).toEqual([]);
      expect(drops).toBeGreaterThan(30);
      expect([...refused].sort()).toEqual(
        REFUSED.flatMap(([what, box]) => (what === kind ? [box] : [])).sort(),
      );
      e.destroy();
    });

  for (const [kind, block] of Object.entries(KINDS))
    it(`${kind}: with the move keys down through the page and up again, each step undone`, () => {
      const e = mk(block);
      const id = idOf(e.tiptap.state.doc);
      const start = e.tiptap.state.doc;
      const pages = [start];
      for (const dir of [1, -1] as const)
        for (let i = 0; i < 80; i++) {
          const { state } = e.tiptap;
          const span = spanOf(state.doc, id);
          const at = nextLanding(state.doc, span, dir);
          const tr = at && placeBlocks(state, span, at);
          if (!tr) break;
          e.tiptap.view.dispatch(tr);
          pages.push(e.tiptap.state.doc);
        }
      const same = changes(kind) ? shapeOfLists : shape;
      expect(same(e.tiptap.state.doc)).toBe(same(start));
      expect(pages.length).toBeGreaterThan(20);
      for (let i = pages.length - 2; i >= 0; i--) {
        e.commands.undo();
        expect(e.tiptap.state.doc.eq(pages[i] ?? start)).toBe(true);
      }
      for (const page of pages.slice(1)) {
        e.commands.redo();
        expect(e.tiptap.state.doc.eq(page)).toBe(true);
      }
      e.destroy();
    });
});
