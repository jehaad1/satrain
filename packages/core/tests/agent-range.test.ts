// @vitest-environment jsdom
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import {
  build,
  builtinFeatureList,
  createEditor,
  type JSONObject,
  type SatrainEditor,
} from "../src/index.ts";

const T = build.text;
const made: SatrainEditor[] = [];
afterEach(() => {
  for (const e of made.splice(0)) e.destroy();
  document.body.replaceChildren();
});
function make(...blocks: unknown[]): SatrainEditor {
  const e = createEditor({ preset: "blocks", content: { type: "doc", content: blocks } as never });
  made.push(e);
  const el = document.createElement("div");
  document.body.append(el);
  e.mount(el);
  return e;
}
/** From the start of `a` to the end of `b`. */
function between(e: SatrainEditor, a: string, b: string = a): { from: number; to: number } {
  let from = -1;
  let to = -1;
  e.tiptap.state.doc.descendants((n, pos) => {
    if (!n.isText) return;
    const text = n.text ?? "";
    if (from < 0 && text.includes(a)) from = pos + text.indexOf(a);
    if (text.includes(b)) to = pos + text.indexOf(b) + b.length;
  });
  if (from < 0 || to < 0) throw new Error(`no ${a} or ${b}`);
  return { from, to };
}
const markdown = (e: SatrainEditor): string => e.getMarkdown().output.trim();
const node = (type: string, content?: unknown[], attrs?: object): JSONObject =>
  ({ type, ...(attrs ? { attrs } : {}), ...(content ? { content } : {}) }) as JSONObject;
const mention = node("mention", undefined, { kind: "user", targetId: "u1", label: "Sara" });
const picture = node("image", [T("Caption")], {
  src: "https://a.example/x.png",
  alt: "A cat",
  width: 40,
});

describe("agent.serializeRange", () => {
  it("EC-AI-11 the words of one block keep their formatting and links", () => {
    const e = make(build.p(T("one "), T("bold", { type: "bold" }), T(" two")));
    expect(e.agent.serializeRange(between(e, "one", "two"))).toMatchObject({
      markdown: "one **bold** two",
      shape: "inline",
      kept: [],
    });
  });

  it("EC-AI-11 what Markdown cannot say is a token, and comes back as it was", () => {
    const e = make(build.p(T("Ask "), mention as never, T(" today")), picture, build.p(T("End")));
    const range = between(e, "Ask", "End");
    const read = e.agent.serializeRange(range);
    expect(read.markdown).toBe("Ask ⟦1: Sara⟧ today\n\n⟦2: image Caption⟧\n\nEnd");
    const report = e.agent.replaceRange(range, "⟦2⟧\n\nToday ask ⟦1: Sara⟧!", { kept: read.kept });
    expect(report.errors).toEqual([]);
    const json = JSON.stringify(e.getJSON());
    expect(json).toContain('"targetId":"u1"');
    expect(json).toContain('"width":40');
    expect(json).toContain("Caption");
    expect(json).not.toContain("⟦");
  });

  it("EC-AI-11 a picture the model forgot is not lost, a token it made up is not written", () => {
    const e = make(build.p(T("A")), picture, build.p(T("B")));
    const range = between(e, "A", "B");
    const { kept } = e.agent.serializeRange(range);
    expect(e.agent.replaceRange(range, "Only words ⟦9: nothing⟧", { kept }).committed).toBe(true);
    expect(e.agent.serializeBlocks().map((b) => b.type)).toEqual(["paragraph", "image"]);
    expect(JSON.stringify(e.getJSON())).not.toContain("⟦");
  });

  it("EC-AI-11 a selection in cells is about the whole table; one with merged cells is left alone", () => {
    const cell = (t: string, attrs = {}): JSONObject =>
      node("tableCell", [build.p(T(t)) as never], attrs);
    const e = make(
      node("table", [
        node("tableRow", [cell("a1"), cell("b1")]),
        node("tableRow", [cell("a2"), cell("b2")]),
      ]),
    );
    const read = e.agent.serializeRange(between(e, "a1", "b2"));
    expect(read.markdown).toContain("a1");
    expect(read.markdown).toContain("b2");
    const wide = make(
      node("table", [
        node("tableRow", [cell("a1", { colspan: 2 })]),
        node("tableRow", [cell("a2"), cell("b2")]),
      ]),
      build.p(T("after")),
    );
    expect(wide.agent.serializeRange(between(wide, "a1", "b2")).markdown).toMatch(
      /^⟦1: table [^⟧]*⟧$/,
    );
  });
});

describe("agent.replaceRange", () => {
  it("EC-AI-12 half a block that is not selected stays, on both sides", () => {
    const e = make(build.p(T("Keep this. Change this.")), build.p(T("And this. But not this.")));
    e.agent.replaceRange(between(e, "Change", "And this."), "New one.\n\nNew two.");
    expect(markdown(e)).toBe("Keep this. New one.\n\nNew two. But not this.");
  });

  it("EC-AI-12 a list in the middle of a paragraph parts it", () => {
    const e = make(build.p(T("Before middle after")));
    e.agent.replaceRange(between(e, "middle"), "- a\n- b");
    expect(e.agent.serializeBlocks().map((b) => b.type)).toEqual([
      "paragraph",
      "bulletList",
      "paragraph",
    ]);
  });

  it("EC-AI-12 whole blocks leave nothing empty behind", () => {
    const e = make(build.p(T("One")), build.p(T("Two")), build.p(T("Three")));
    e.agent.replaceRange(between(e, "One", "Two"), "## Title\n\n- a\n- b");
    expect(markdown(e)).toBe("## Title\n\n- a\n- b\n\nThree");
    const one = make(build.p(T("One")));
    one.agent.replaceRange(between(one, "One"), "- a\n- b");
    expect(markdown(one)).toBe("- a\n- b");
  });

  it("EC-AI-12 items of a list stay items of it; the others are not touched", () => {
    const e = make(build.ul([T("a")], [T("b")], [T("c")], [T("d")]));
    const before = e.agent.serializeBlocks()[0]?.id;
    e.agent.replaceRange(between(e, "b", "c"), "- x\n- y\n- z");
    expect(markdown(e)).toBe("- a\n- x\n- y\n- z\n- d");
    expect(e.agent.serializeBlocks()[0]?.id).toBe(before);
    e.agent.replaceRange(between(e, "x"), "- x1\n- x2");
    expect(markdown(e)).toBe("- a\n- x1\n- x2\n- y\n- z\n- d");
    e.agent.replaceRange(between(e, "a", "d"), "Now it is a sentence.");
    expect(markdown(e)).toBe("Now it is a sentence.");
  });

  it("EC-AI-12 a block inside a column, a callout or a toggle: only that block", () => {
    const e = make(
      node("columns", [
        node("column", [build.p(T("left one")), build.p(T("left two"))] as never),
        node("column", [build.p(T("right"))] as never),
      ]),
      node("callout", [build.p(T("note one")), build.p(T("note two"))] as never),
    );
    e.agent.replaceRange(between(e, "left one", "left two"), "L1\n\nL2\n\nL3");
    e.agent.replaceRange(between(e, "note one"), "N1\n\nN2");
    const json = JSON.stringify(e.getJSON());
    for (const word of ["L1", "L2", "L3", "right", "N1", "N2", "note two"])
      expect(json).toContain(word);
    expect(e.agent.serializeBlocks().map((b) => b.type)).toEqual(["columns", "callout"]);
  });

  it("EC-AI-13 colors, underlines and comments follow their words; alignment and ids their blocks", () => {
    const e = make(
      node(
        "paragraph",
        [
          T("The "),
          T("quikc", { type: "underline" }),
          T(" fox is "),
          T("red", { type: "textColor", attrs: { color: "red" } }),
          T("."),
        ] as never,
        { textAlign: "center" },
      ),
      node("paragraph", [T("Next")] as never, { textAlign: "end" }),
    );
    const ids = e.agent.serializeBlocks().map((b) => b.id);
    e.agent.replaceRange(between(e, "The ", "Next"), "The quick fox is always red.\n\nThen");
    const [first, second] = e.getJSON()["content"] as unknown as {
      attrs: { id: string; textAlign: string };
      content: { text: string; marks?: { type: string }[] }[];
    }[];
    expect(first?.content.find((c) => c.marks?.[0]?.type === "underline")?.text).toBe("quick");
    expect(first?.content.find((c) => c.marks?.[0]?.type === "textColor")?.text).toBe("red");
    expect([first?.attrs.textAlign, second?.attrs.textAlign]).toEqual(["center", "end"]);
    expect([first?.attrs.id, second?.attrs.id]).toEqual(ids);
  });

  it("EC-AI-12 code stays code: no fence, no formatting", () => {
    const e = make(node("codeBlock", [T("let a = 1;\nlet b = 2;")] as never, { language: "js" }));
    const range = between(e, "let a", "= 2;");
    expect(e.agent.serializeRange(range)).toMatchObject({
      shape: "code",
      markdown: "let a = 1;\nlet b = 2;",
    });
    e.agent.replaceRange(range, "```js\nconst **a** = 1;\n```");
    expect(e.tiptap.state.doc.textContent).toBe("const **a** = 1;");
    expect(e.agent.serializeBlocks()[0]?.type).toBe("codeBlock");
  });

  it("EC-AI-12 whatever is selected and whatever comes back: nothing outside changes, and one undo brings all back", () => {
    const answers = [
      "Words",
      "One\n\nTwo",
      "- a\n- b",
      "1. a\n2. b",
      "# T\n\nText",
      "> q",
      "```\ncode\n```",
      "- [ ] t",
      "| a | b |\n| --- | --- |\n| 1 | 2 |",
      "---",
      "$$\nx\n$$",
    ];
    const blocks = (): JSONObject[] => [
      build.h(2, T("Heading words")) as never,
      build.p(T("alpha beta gamma")) as never,
      build.ul([T("item one")], [T("item two")], [T("item three")]) as never,
      node("callout", [
        build.p(T("inside note")),
        build.ul([T("deep one")], [T("deep two")]),
      ] as never),
      node("toggle", [
        node("toggleSummary", [T("sum up")] as never),
        node("toggleContent", [build.p(T("hidden text"))] as never),
      ]),
      node("columns", [
        node("column", [build.p(T("col one"))] as never),
        node("column", [build.p(T("col two")), build.p(T("col three"))] as never),
      ]),
      node("codeBlock", [T("code here")] as never),
      node("table", [
        node("tableRow", [
          node("tableCell", [build.p(T("cell a"))] as never),
          node("tableCell", [build.p(T("cell b"))] as never),
        ]),
      ]),
      build.p(T("omega end")) as never,
    ];
    const e = make(...blocks());
    const size = e.tiptap.state.doc.content.size;
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: size }),
        fc.integer({ min: 0, max: size }),
        fc.constantFrom(...answers),
        (a, b, answer) => {
          const { doc } = e.tiptap.state;
          const range = { from: Math.min(a, b), to: Math.max(a, b) };
          const read = e.agent.serializeRange(range);
          const before = doc.textBetween(0, read.from, "", "");
          const after = doc.textBetween(read.to, doc.content.size, "", "");
          const report = e.agent.replaceRange(range, answer, { kept: read.kept });
          const now = e.tiptap.state.doc;
          now.check();
          const text = now.textBetween(0, now.content.size, "", "");
          expect(report.committed).toBe(true);
          expect(text.startsWith(before)).toBe(true);
          expect(text.endsWith(after)).toBe(true);
          expect(text.length).toBeGreaterThanOrEqual(before.length + after.length);
          e.commands.undo();
          expect(e.tiptap.state.doc.textContent).toBe(doc.textContent);
          expect(e.tiptap.state.doc.childCount).toBe(doc.childCount);
        },
      ),
      { numRuns: 400 },
    );
  });
});

describe("how a model learns to write", () => {
  it("EC-AI-14 every example is read as the block or mark it stands for", () => {
    const e = createEditor({
      preset: "document",
      features: Object.fromEntries(builtinFeatureList.map((f) => [f.id, true])),
    });
    made.push(e);
    const shown = e.agent.manifest().features.filter((f) => f.markdown !== null);
    expect(shown.length).toBeGreaterThan(15);
    for (const f of shown) {
      const json = JSON.stringify(e.agent.parseMarkdown(f.markdown ?? ""));
      for (const name of [...f.nodes, ...f.marks]) expect(json, f.id).toContain(`"type":"${name}"`);
      expect(json, f.id).not.toMatch(/:::|\[!|\|/);
    }
  });

  it("EC-AI-14 for writing the prompt is short and has no ids; what cannot be written is named", () => {
    const e = make(build.p(T("a")));
    const prompt = e.agent.prompt("writing");
    expect(prompt).toContain("- [ ] To do");
    expect(prompt).toMatch(/Not possible here.*underline/);
    expect(prompt).not.toContain("insert_blocks");
    expect(prompt.length).toBeLessThan(e.agent.prompt().length / 2);
  });
});
