import { arbitraryDoc, outline } from "@satrain/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { besideAt, land, landBeside, landingAt, nextLanding } from "../src/placement/index.ts";

const { p: para, text, ul, ol, callout, quote, toggle, columns, hr } = build;
const p = (value: string) => para(text(value));
const tasks = (...items: readonly (readonly [boolean, ...ReturnType<typeof para>[]])[]) =>
  build.node(
    "taskList",
    {},
    ...items.map(([checked, ...blocks]) => build.node("taskItem", { checked }, ...blocks)),
  );
const table = () =>
  build.node(
    "table",
    {},
    build.node(
      "tableRow",
      {},
      build.node("tableCell", {}, p("c1")),
      build.node("tableCell", {}, p("c2")),
    ),
  );
const mk = (...blocks: readonly JSONObject[]): SatrainEditor =>
  createEditor({ preset: "blocks", content: build.doc(...blocks) });

type Doc = SatrainEditor["tiptap"]["state"]["doc"];
/** The block whose text starts with `value`: the item for the first line of one, the table for its cell. */
function spanOf(e: SatrainEditor, value: string, last = value): { from: number; to: number } {
  const doc: Doc = e.tiptap.state.doc;
  const find = (needle: string) => {
    let hit: { from: number; to: number } | null = null;
    doc.descendants((node, pos) => {
      if (hit || !node.isTextblock || !node.textContent.startsWith(needle)) return;
      const $pos = doc.resolve(pos);
      let depth = 0;
      for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type.name === "table") depth = d;
      const own = $pos.parent.type.name;
      if (!depth && (own === "listItem" || own === "taskItem") && $pos.index() === 0)
        depth = $pos.depth;
      if (!depth && own === "toggle") depth = $pos.depth;
      hit = depth
        ? { from: $pos.before(depth), to: $pos.after(depth) }
        : { from: pos, to: pos + node.nodeSize };
    });
    if (!hit) throw new Error(`no block ${needle}`);
    return hit as { from: number; to: number };
  };
  return { from: find(value).from, to: find(last).to };
}
/** Put a block right after (or before) another one, as a person points at it. */
function put(
  e: SatrainEditor,
  what: string,
  side: "after" | "before",
  where: string,
  copy = false,
) {
  const span = spanOf(e, what);
  const target = spanOf(e, where);
  const at = landingAt(e.tiptap.state.doc, span, side === "after" ? target.to : target.from);
  if (!at) return null;
  const tr = e.tiptap.state.tr;
  land(tr, span, at, copy);
  e.tiptap.view.dispatch(tr);
  return at;
}
const starts = (e: SatrainEditor): unknown[] => {
  const out: unknown[] = [];
  e.tiptap.state.doc.descendants((n) => {
    if (n.type.name === "orderedList") out.push(n.attrs["start"]);
  });
  return out;
};
const ids = (e: SatrainEditor): string[] => {
  const out: string[] = [];
  e.tiptap.state.doc.descendants((n) => {
    if (typeof n.attrs["id"] === "string") out.push(n.attrs["id"]);
  });
  return out;
};

describe("EC-DND-21 a block let go between two list items: the list goes on around it", () => {
  it("a table between two tasks keeps their ticks, and one undo puts it back", () => {
    const e = mk(table(), tasks([true, p("a")], [false, p("b")], [true, p("c")]));
    const before = outline(e);
    put(e, "c1", "after", "b");
    expect(outline(e)).toBe(
      'doc[tl[ti+[p"a"] ti[p"b"]] table[tableRow[tableCell[p"c1"] tableCell[p"c2"]]] tl[ti+[p"c"]]]',
    );
    e.commands.undo();
    expect(outline(e)).toBe(before);
  });
  it("numbers go on after the block, and taking it out makes one list again", () => {
    const e = mk(ol([p("a")], [p("b")], [p("c")]), p("x"));
    put(e, "x", "after", "b");
    expect(outline(e)).toBe('doc[ol[li[p"a"] li[p"b"]] p"x" ol[li[p"c"]]]');
    expect(starts(e)).toEqual([1, 3]);
    put(e, "x", "after", "c");
    expect(outline(e)).toBe('doc[ol[li[p"a"] li[p"b"] li[p"c"]] p"x"]');
    expect(starts(e)).toEqual([1]);
  });
  it("at the ends of a list nothing is cut", () => {
    const e = mk(p("x"), ul([p("a")], [p("b")]));
    put(e, "x", "after", "b");
    expect(outline(e)).toBe('doc[ul[li[p"a"] li[p"b"]] p"x"]');
    put(e, "x", "before", "a");
    expect(outline(e)).toBe('doc[p"x" ul[li[p"a"] li[p"b"]]]');
  });
  it("in a nested list only that list is cut", () => {
    const e = mk(ul([p("a"), ul([p("a1")], [p("a2")])], [p("b")]), hr());
    const doc = e.tiptap.state.doc;
    const at = landingAt(
      doc,
      { from: doc.content.size - 1, to: doc.content.size },
      spanOf(e, "a1").to,
    );
    expect(at?.split).toBe(true);
    const tr = e.tiptap.state.tr;
    if (at) land(tr, { from: doc.content.size - 1, to: doc.content.size }, at);
    expect(outline({ ...tr.doc.toJSON() })).toBe(
      'doc[ul[li[p"a" ul[li[p"a1"]] hr ul[li[p"a2"]]] li[p"b"]]]',
    );
  });
  it("a task among bullets stays a task, a bullet among numbers takes a number", () => {
    const e = mk(ul([p("a")], [p("b")]), tasks([true, p("t")]));
    put(e, "t", "after", "a");
    expect(outline(e)).toBe('doc[ul[li[p"a"]] tl[ti+[p"t"]] ul[li[p"b"]]]');
    const n = mk(ol([p("1")], [p("2")]), ul([p("x")]));
    put(n, "x", "after", "1");
    expect(outline(n)).toBe('doc[ol[li[p"1"] li[p"x"] li[p"2"]]]');
  });
  it("an item let go outside a list starts one, or joins the list of its kind that is there", () => {
    const e = mk(p("top"), p("mid"), ul([p("a")], [p("b")]));
    put(e, "b", "after", "top");
    expect(outline(e)).toBe('doc[p"top" ul[li[p"b"]] p"mid" ul[li[p"a"]]]');
    put(e, "a", "before", "mid");
    expect(outline(e)).toBe('doc[p"top" ul[li[p"b"] li[p"a"]] p"mid"]');
  });
  it("a copy leaves the original, with its id, where it was", () => {
    const e = mk(p("x"), ul([p("a")], [p("b")]));
    const id = e.tiptap.state.doc.firstChild?.attrs["id"];
    put(e, "x", "after", "a", true);
    expect(outline(e)).toBe('doc[p"x" ul[li[p"a"]] p"x" ul[li[p"b"]]]');
    expect(e.tiptap.state.doc.firstChild?.attrs["id"]).toBe(id);
    expect(new Set(ids(e)).size).toBe(ids(e).length);
  });
  it("a container that gave its last block keeps an empty line; a column that did goes", () => {
    const e = mk(callout("info", p("in")), columns([p("l")], [p("r1"), p("r2")]), p("end"));
    put(e, "in", "after", "end");
    expect(outline(e)).toBe(
      'doc[callout[p""] columns[column[p"l"] column[p"r1" p"r2"]] p"end" p"in"]',
    );
    put(e, "l", "after", "end");
    expect(outline(e)).toBe('doc[callout[p""] p"r1" p"r2" p"end" p"l" p"in"]');
  });
});

describe("EC-DND-22 a block let go beside another makes columns", () => {
  const beside = (e: SatrainEditor, what: string, where: string, side: "start" | "end") => {
    const span = spanOf(e, what);
    const at = besideAt(e.tiptap.state.doc, span, spanOf(e, where).from, side);
    const tr = e.tiptap.state.tr;
    if (at && !at.noop) landBeside(tr, span, at);
    expect(() => tr.doc.check()).not.toThrow();
    return { at, out: outline({ ...tr.doc.toJSON() }) };
  };
  it("on either side, from before and after", () => {
    const e = mk(p("a"), p("b"), p("c"));
    expect(beside(e, "a", "c", "end").out).toBe('doc[p"b" columns[column[p"c"] column[p"a"]]]');
    expect(beside(e, "c", "a", "start").out).toBe('doc[columns[column[p"c"] column[p"a"]] p"b"]');
    expect(beside(e, "a", "a", "end").at?.noop).toBe(true);
  });
  it("a column can be added up to five, and moved", () => {
    const e = mk(columns([p("1")], [p("2")]), p("x"));
    const doc = e.tiptap.state.doc;
    const at = besideAt(doc, spanOf(e, "x"), 1, "end");
    const tr = e.tiptap.state.tr;
    if (at) landBeside(tr, spanOf(e, "x"), at);
    expect(outline({ ...tr.doc.toJSON() })).toBe(
      'doc[columns[column[p"1"] column[p"x"] column[p"2"]]]',
    );
    const last = doc.resolve(spanOf(e, "2").from).before();
    const swap = besideAt(doc, spanOf(e, "1"), last, "end");
    const tr2 = e.tiptap.state.tr;
    if (swap) landBeside(tr2, spanOf(e, "1"), swap);
    expect(outline({ ...tr2.doc.toJSON() })).toBe('doc[columns[column[p"2"] column[p"1"]] p"x"]');
    const five = mk(columns([p("1")], [p("2")], [p("3")], [p("4")], [p("5")]), p("x"));
    expect(besideAt(five.tiptap.state.doc, spanOf(five, "x"), 1, "end")).toBeNull();
  });
});

describe("EC-DND-11 the next place up and down", () => {
  const step = (e: SatrainEditor, what: string, dir: 1 | -1): string => {
    const span = spanOf(e, what);
    const at = nextLanding(e.tiptap.state.doc, span, dir);
    const tr = e.tiptap.state.tr;
    if (at) land(tr, span, at);
    if (tr.docChanged) e.tiptap.view.dispatch(tr);
    return outline(e);
  };
  it("goes through a list one item at a time and comes back the same way", () => {
    const e = mk(p("x"), ol([p("a")], [p("b")]), p("z"));
    const seen = [outline(e)];
    for (let i = 0; i < 3; i++) seen.push(step(e, "x", 1));
    expect(seen[1]).toBe('doc[ol[li[p"a"]] p"x" ol[li[p"b"]] p"z"]');
    expect(seen[2]).toBe('doc[ol[li[p"a"] li[p"b"]] p"x" p"z"]');
    expect(seen[3]).toBe('doc[ol[li[p"a"] li[p"b"]] p"z" p"x"]');
    for (let i = 2; i >= 0; i--) expect(step(e, "x", -1)).toBe(seen[i]);
  });
  it("leaves a container at its end and stops at the end of the page", () => {
    const e = mk(toggle([text("t")], p("in"), p("in2")), p("z"));
    expect(step(e, "in2", 1)).toBe('doc[toggle[summary"t" body[p"in"]] p"in2" p"z"]');
    const last = mk(p("a"), p("b"));
    expect(nextLanding(last.tiptap.state.doc, spanOf(last, "b"), 1)).toBeNull();
  });
  it("a nested item leaves its list below its parent", () => {
    const e = mk(ul([p("a"), ul([p("a1")])], [p("b")]));
    expect(step(e, "a1", 1)).toBe('doc[ul[li[p"a"] li[p"a1"] li[p"b"]]]');
  });
});

/** Every character of the page, in no particular order. */
const letters = (doc: Doc): string =>
  [...doc.textBetween(0, doc.content.size, "", "")].sort().join("");

describe("EC-DND-21 every block into every gap", () => {
  it("a list, a heading and a list go into another list: what is left selected is one run of blocks", () => {
    // Found by the property below. Both lists become part of the halves they touch, in two different lists.
    const e = mk(p("a"), ul([p("b")]), build.h(1, text("c")), ul([p("d")]), ul([p("e")], [p("f")]));
    const doc = e.tiptap.state.doc;
    const span = { from: 3, to: 20 };
    expect(doc.slice(span.from, span.to).content.childCount).toBe(3);
    const at = landingAt(doc, span, 26);
    if (!at) throw new Error("no place");
    const tr = e.tiptap.state.tr;
    const { from, to } = land(tr, span, at);
    expect(tr.doc.resolve(from).sameParent(tr.doc.resolve(to))).toBe(true);
    expect(tr.doc.textBetween(from, to, " ")).toBe("e b c d f");
    e.tiptap.view.dispatch(tr);
    expect(outline(e)).toBe('doc[p"a" ul[li[p"e"] li[p"b"]] h1"c" ul[li[p"d"] li[p"f"]]]');
  });

  it("never loses a character, an id or the shape of the page", () => {
    const rich = fc.constant(
      build.doc(
        p("one"),
        ol([p("n1")], [p("n2"), tasks([true, p("t1"), p("t1b")], [false, p("t2")])], [p("n3")]),
        callout("info", p("c1"), ul([p("u1")], [p("u2")])),
        quote(p("q")),
        toggle([text("tg")], p("b1"), ol([p("o1")], [p("o2")])),
        columns([p("l1"), table()], [p("r1")]),
        hr(),
        table(),
      ),
    );
    fc.assert(
      fc.property(fc.oneof(rich, arbitraryDoc()), fc.nat(), fc.nat(3), (content, pick, more) => {
        const e = createEditor({ preset: "blocks", content: content as never });
        const doc = e.tiptap.state.doc;
        const spans: { from: number; to: number }[] = [];
        doc.descendants((node, pos) => {
          const group = (node.type.spec.group ?? "").split(" ");
          if (!group.includes("block") && !/Item$/.test(node.type.name)) return !node.isTextblock;
          const $pos = doc.resolve(pos);
          if (/Item$/.test($pos.parent.type.name) && $pos.index() === 0) return !node.isTextblock;
          let to = pos + node.nodeSize;
          for (let i = 1; i <= more && $pos.index() + i < $pos.parent.childCount; i++)
            to += $pos.parent.child($pos.index() + i).nodeSize;
          spans.push({ from: pos, to });
          return !node.isTextblock;
        });
        const span = spans[pick % spans.length];
        if (!span) return;
        const moved = doc
          .slice(span.from, span.to)
          .content.textBetween(0, span.to - span.from, "", "");
        const all = letters(doc);
        const kept = new Set(ids(e));
        for (let pos = 0; pos <= doc.content.size; pos++) {
          for (const run of [
            (tr: typeof e.tiptap.state.tr) => {
              const at = landingAt(doc, span, pos);
              return at && !at.noop ? land(tr, span, at) : null;
            },
            (tr: typeof e.tiptap.state.tr) => {
              const node = doc.nodeAt(pos);
              const at =
                node && !node.isText ? besideAt(doc, span, pos, pos % 2 ? "end" : "start") : null;
              return at && !at.noop ? landBeside(tr, span, at) : null;
            },
          ]) {
            const tr = e.tiptap.state.tr;
            const landed = run(tr);
            if (!landed) continue;
            tr.doc.check();
            expect(letters(tr.doc)).toBe(all);
            // The blocks are where the engine says they are.
            expect(tr.doc.textBetween(landed.from, landed.to, "", "")).toContain(moved);
            expect(tr.doc.resolve(landed.from).sameParent(tr.doc.resolve(landed.to))).toBe(true);
            tr.doc.descendants((n) => {
              const id = n.attrs["id"];
              if (typeof id === "string") expect(kept.has(id)).toBe(true);
              if (/List$/.test(n.type.name)) expect(n.childCount).toBeGreaterThan(0);
            });
          }
        }
        e.destroy();
      }),
      { numRuns: Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 60) },
    );
  }, 60_000);
});
