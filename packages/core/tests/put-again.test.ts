import { describe, expect, it } from "vitest";
import { build, createContentEngine, type JSONObject } from "../src/index.ts";
import { EditorState, Fragment, type ProseNode } from "../src/kernel/index.ts";
import { putAgain } from "../src/sync/put-again.ts";

const engine = createContentEngine({ preset: "blocks" });
const { schema } = engine.compiled;
const { doc, p, h, text, tasks } = build;
const page = (...blocks: readonly JSONObject[]): ProseNode => schema.nodeFromJSON(doc(...blocks));

/** Puts the first line of one page in the place of the first line of another one, and gives back what was written. */
function put(
  from: ProseNode,
  to: ProseNode,
): { readonly doc: ProseNode; readonly kinds: string[] } {
  const { tr } = EditorState.create({ doc: from });
  const [old, node] = [from.firstChild, to.firstChild];
  if (!old || !node) throw new Error("no line");
  putAgain(tr, { from: 0, to: old.nodeSize, node });
  return { doc: tr.doc, kinds: tr.steps.map((step) => String(step.toJSON().stepType)) };
}
const lettersWritten = (from: ProseNode, words: Fragment): { text: string; written: string } => {
  const { tr } = EditorState.create({ doc: from });
  const size = from.firstChild?.content.size ?? 0;
  putAgain(tr, { from: 1, to: 1 + size, node: words });
  const written = tr.steps.map((step) => {
    const { slice } = step as { slice?: { content: Fragment } }; // as-ok: which kinds have one
    return slice?.content.textBetween(0, slice.content.size) ?? "";
  });
  return { text: tr.doc.firstChild?.textContent ?? "", written: written.join("|") };
};

describe("a repair writes no more than differs", () => {
  it("a format as a format", () => {
    const want = page(p(text("one "), text("two", { type: "bold" })));
    const { doc: now, kinds } = put(page(p(text("one two"))), want);
    expect(now.eq(want)).toBe(true);
    expect(kinds).toEqual(["addMark"]);
  });
  it("a format that goes", () => {
    const want = page(p(text("one two")));
    const { doc: now, kinds } = put(page(p(text("one "), text("two", { type: "bold" }))), want);
    expect(now.eq(want)).toBe(true);
    expect(kinds).toEqual(["removeMark"]);
  });
  it("another kind of line, without its words", () => {
    const want = page(h(2, text("one two")));
    const { doc: now, kinds } = put(page(p(text("one two"))), want);
    expect(now.firstChild?.type.name).toBe("heading");
    expect(now.textContent).toBe("one two");
    expect(kinds).toEqual(["replaceAround"]);
  });
  it("only the letters that are missing", () => {
    const words = page(p(text("one and two"))).firstChild?.content ?? Fragment.empty;
    expect(lettersWritten(page(p(text("one two"))), words)).toEqual({
      text: "one and two",
      written: "and ",
    });
  });
  it("an emoji whole, also beside one that is half the same", () => {
    const words = page(p(text("a😁b"))).firstChild?.content ?? Fragment.empty;
    expect(lettersWritten(page(p(text("a😀b"))), words)).toEqual({ text: "a😁b", written: "😁" });
  });
  it("nothing that its parent cannot hold", () => {
    const from = page(tasks([false, text("one")]));
    const { tr } = EditorState.create({ doc: from });
    let at = -1;
    from.descendants((node, pos) => {
      if (node.isTextblock) at = pos;
    });
    const node = page(h(2, text("one"))).firstChild;
    putAgain(tr, { from: at, to: at + (from.nodeAt(at)?.nodeSize ?? 0), node });
    expect(() => tr.doc.check()).not.toThrow();
    expect(tr.doc.textContent).toBe("one");
  });
});
