// @vitest-environment jsdom
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { directionMarks } from "../src/features/block-attrs/dir-auto-marks.ts";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";
import type { DecorationSet, ProseNode } from "../src/kernel/index.ts";

const T = build.text;
const open: SatrainEditor[] = [];
/** The real key path (`keyboardShortcut` maps the steps of a transaction twice and can lose the second). */
const enter = (e: SatrainEditor): boolean =>
  e.tiptap.view.someProp("handleKeyDown", (f) =>
    f(e.tiptap.view, new KeyboardEvent("keydown", { key: "Enter", cancelable: true })),
  ) === true;
/** The marks are read by a chunk fetched on mount: let it arrive before the caret is moved. */
async function mk(blocks: JSONObject[]): Promise<SatrainEditor> {
  await import("../src/features/block-attrs/dir-auto-marks.ts");
  const el = document.createElement("div");
  document.body.append(el);
  const e = createEditor({ preset: "blocks", content: build.doc(...blocks) });
  e.mount(el);
  open.push(e);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return e;
}
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});
/** What each top-level block of the editor DOM says, `null` for none. */
const flows = (e: SatrainEditor): (string | null)[] =>
  [...e.tiptap.view.dom.children].map((c) => c.getAttribute("data-auto-dir"));
const caret = (e: SatrainEditor, pos: number): void => {
  e.tiptap.commands.setTextSelection(pos);
};

describe("EC-BID-04 data-auto-dir on the text block the caret is in (editor DOM only)", () => {
  it("says how the block under the caret reads, never in the JSON, the HTML or as a dir attribute", async () => {
    const e = await mk([
      build.p(T("مرحبا")),
      build.h(2, T("abc")),
      { type: "paragraph", attrs: { dir: "rtl" }, content: [T("own")] },
      build.p(T("123 ...")),
      build.p(),
    ]);
    // A line with no letter yet follows the block before it, caret in it or not.
    caret(e, 2);
    expect(flows(e)).toEqual(["rtl", null, null, "rtl", null]);
    caret(e, 9); // the heading
    expect(flows(e)).toEqual([null, "ltr", null, "rtl", null]);
    // An own `dir` needs no mark.
    caret(e, 14);
    expect(flows(e)).toEqual([null, null, null, "rtl", null]);
    caret(e, 22);
    expect(flows(e)).toEqual([null, null, null, "rtl", null]);
    // An empty line follows it too, but only shows (a caret, a hint) while the caret is in it.
    caret(e, 28);
    expect(flows(e)).toEqual([null, null, null, "rtl", "rtl"]);
    for (const child of e.tiptap.view.dom.children)
      expect(child.hasAttribute("dir")).toBe(child.textContent === "own");
    expect(JSON.stringify(e.getJSON())).not.toContain("auto");
    expect(e.getHTML()).not.toContain("auto-dir");
    expect(e.getHTML()).not.toContain('dir="auto"');
  });

  it("follows the caret and the edits: first letter typed, a split, a join and a dir set or cleared", async () => {
    const e = await mk([build.p(), build.p(T("one")), build.p(T("two"))]);
    caret(e, 1);
    expect(flows(e)).toEqual([null, null, null]);
    // The first strong letter typed into the empty block gives it a way.
    e.tiptap.commands.insertContent("س");
    expect(flows(e)).toEqual(["rtl", null, null]);
    caret(e, 5); // o|ne
    e.tiptap.commands.splitBlock();
    expect(flows(e)).toEqual([null, null, "ltr", null]);
    e.tiptap.commands.joinBackward();
    expect(flows(e)).toEqual([null, "ltr", null]);
    // An explicit direction replaces it, and clearing it brings it back.
    caret(e, 5);
    e.tiptap.commands.updateAttributes("paragraph", { dir: "rtl" });
    expect(flows(e)).toEqual([null, null, null]);
    e.tiptap.commands.updateAttributes("paragraph", { dir: null });
    expect(flows(e)).toEqual([null, "ltr", null]);
  });

  it("marks the block of the moving end of a range and only that", async () => {
    const e = await mk([build.p(T("abc")), build.p(T("مرحبا")), build.p(T("دعاء"))]);
    e.tiptap.commands.setTextSelection({ from: 2, to: 14 });
    expect(flows(e)).toEqual([null, null, "rtl"]);
    e.tiptap.commands.setTextSelection({ from: 14, to: 2 });
    expect(flows(e)).toEqual(["ltr", null, null]);
  });

  it("does not turn a block into one with an explicit dir when it is saved and loaded again", async () => {
    const e = await mk([build.p(T("مرحبا"))]);
    caret(e, 2);
    const again = await mk([]);
    again.setContent(build.doc(...((e.getJSON()["content"] as JSONObject[]) ?? [])));
    expect(JSON.stringify(again.getJSON())).not.toContain('"dir"');
  });
});

const li = (...content: JSONObject[]): JSONObject => ({ type: "listItem", content });
const ul = (...content: JSONObject[]): JSONObject => ({ type: "bulletList", content });
/** Every mark in the editor DOM, as `tag:direction` with a `*` when all lines of the block take it. */
const marks = (e: SatrainEditor): string[] =>
  [...e.tiptap.view.dom.querySelectorAll("[data-auto-dir]")].map(
    (el) =>
      `${el.tagName.toLowerCase()}:${el.getAttribute("data-auto-dir")}${el.hasAttribute("data-auto-lines") ? "*" : ""}`,
  );

describe("EC-BID-12 a block with no letters follows the text before it, else the page", () => {
  it("asks for nothing in a left-to-right page of Latin text", async () => {
    const e = await mk([
      build.p(T("abc")),
      build.p(T("123")),
      ul(li(build.p(T("one")))),
      build.p(),
    ]);
    caret(e, e.tiptap.state.doc.content.size - 1);
    expect(marks(e)).toEqual([]);
  });

  it("marks the lines of a right-to-left page and of a block with a direction of its own", async () => {
    const e = await mk([build.p(T("- 5")), build.p(T("abc")), build.p(T("(1)"))]);
    e.setContent({ ...e.getJSON(), attrs: { dir: "rtl" } } as JSONObject);
    caret(e, 2);
    expect(flows(e)).toEqual(["rtl", null, null]); // nothing before it: the page; after Latin text: Latin
    caret(e, 14);
    expect(flows(e)).toEqual(["rtl", null, "ltr"]);
  });

  it("follows the text through empty blocks, lists and code, but not from one table cell to the next", async () => {
    const cell = (...content: JSONObject[]): JSONObject => ({ type: "tableCell", content });
    const row = (...content: JSONObject[]): JSONObject => ({ type: "tableRow", content });
    const e = await mk([
      build.p(T("مرحبا")),
      build.p(),
      { type: "codeBlock", content: [T("let a")] },
      build.p(T("12")),
      { type: "table", content: [row(cell(build.p(T("abc"))), cell(build.p(T("34"))))] },
      build.p(T("56")),
    ]);
    expect(marks(e)).toEqual(["p:rtl", "p:rtl*", "p:rtl*"]);
    expect(flows(e)).toEqual(["rtl", null, null, "rtl", null, "rtl"]);
  });

  it("gives every line of a block its way when a line of it has no letter (Shift+Enter)", async () => {
    const br: JSONObject = { type: "hardBreak" };
    const e = await mk([
      build.p(T("abc")),
      { type: "paragraph", content: [T("مرحبا"), br, T("12")] },
      { type: "paragraph", content: [T("مرحبا"), br, T("abc"), br, T("12")] },
    ]);
    // The second block's lines disagree: each keeps its own way.
    expect(marks(e)).toEqual(["p:ltr", "p:rtl*"]);
  });

  it("marks what follows again when the text before it changes, and takes the mark off again", async () => {
    const e = await mk([build.p(), build.p(T("1")), build.p(), build.p(T("2")), build.p(T("a"))]);
    caret(e, 1);
    expect(flows(e)).toEqual([null, null, null, null, null]);
    e.tiptap.commands.insertContent("س");
    expect(flows(e)).toEqual(["rtl", "rtl", null, "rtl", null]);
    e.tiptap.commands.insertContentAt(1, "x");
    expect(flows(e)).toEqual(["ltr", null, null, null, null]);
    e.tiptap.commands.deleteRange({ from: 1, to: 2 });
    expect(flows(e)).toEqual(["rtl", "rtl", null, "rtl", null]);
    expect(JSON.stringify(e.getJSON())).not.toContain("dir");
    expect(e.getHTML()).not.toContain("auto-");
  });
});

describe("EC-BID-13 a list and its items read the way of their own text", () => {
  it("marks a list that reads against the page, and only the items that read against their list", async () => {
    const e = await mk([
      build.p(T("abc")),
      ul(li(build.p(T("واحد"))), li(build.p(T("two"))), li(build.p(T("3")))),
      ul(li(build.p(T("one"))), li(build.p(T("اثنان")), ul(li(build.p(T("ثلاثة")))))),
    ]);
    expect(marks(e)).toEqual(["p:ltr", "ul:rtl", "li:ltr", "li:ltr", "li:rtl"]);
  });

  it("reads a direction set on the list or on the item's text, and task lists the same way", async () => {
    const e = await mk([
      build.p(T("abc")),
      { type: "bulletList", attrs: { dir: "rtl" }, content: [li(build.p(T("واحد")))] },
      ul(li({ type: "paragraph", attrs: { dir: "rtl" }, content: [T("one")] })),
      {
        type: "taskList",
        content: [{ type: "taskItem", attrs: { checked: false }, content: [build.p(T("مهمة"))] }],
      },
    ]);
    expect(marks(e)).toEqual(["p:ltr", "ul:rtl", "ul:rtl"]);
  });
});

describe("EC-BID-15 a quote, a callout and a toggle read the way of their own first words", () => {
  const way = (e: SatrainEditor, selector: string): (string | null)[] =>
    [...e.tiptap.view.dom.querySelectorAll(selector)].map((el) => el.getAttribute("data-auto-dir"));
  const toggle = (title: string, body: string): JSONObject =>
    build.node(
      "toggle",
      {},
      build.node("toggleSummary", {}, T(title)),
      build.node("toggleContent", {}, build.p(T(body))),
    );

  it("marks the block that has the bar, the sign or the arrow, not only its words", async () => {
    const e = await mk([
      build.p(T("abc")),
      build.node("blockquote", {}, build.p(T("اقتباس")), build.p(T("two"))),
      build.node("callout", {}, build.p(T("تنبيه"))),
      toggle("عنوان", "نص"),
      build.node("blockquote", {}, build.p(T("plain"))),
      build.node("callout", {}, ul(li(build.p(T("واحد"))))),
    ]);
    expect(way(e, "blockquote")).toEqual(["rtl", null]);
    expect(way(e, ".satrain-callout")).toEqual(["rtl", "rtl"]);
    expect(way(e, ".satrain-toggle")).toEqual(["rtl"]);
  });
});

describe("EC-BID-18 an indented line is indented where it starts to read", () => {
  it("says how it reads when that is against the page, and stays so when the caret comes and goes", async () => {
    const e = await mk([
      build.p(T("abc")),
      build.node("paragraph", { indent: 2 }, T("سطر بعيد عن الحافة")),
      build.node("paragraph", { indent: 2 }, T("in the page's way")),
      build.p(T("سطر")),
    ]);
    caret(e, 2);
    expect(flows(e)).toEqual(["ltr", "rtl", null, null]);
    caret(e, 8);
    expect(flows(e)).toEqual([null, "rtl", null, null]);
  });
});

/** A set of marks in the words of {@link marks}. */
const describeMarks = (set: DecorationSet, doc: ProseNode): string[] =>
  set.find().map((deco) => {
    const attrs = (deco as unknown as { type: { attrs: Record<string, string> } }).type.attrs;
    if (attrs["nodeName"] === "bdi") return `bdi:${doc.textBetween(deco.from, deco.to)}`;
    const name = doc.nodeAt(deco.from)?.type.name ?? "";
    const tag = name.endsWith("List") ? "ul" : name.endsWith("Item") ? "li" : "p";
    return `${tag}:${attrs["data-auto-dir"]}${"data-auto-lines" in attrs ? "*" : ""}`;
  });

describe("EC-BID-12 marks after any edit", () => {
  const texts = ["", "12", "-", "abc", "مرحبا", "5 س", "7 x", "س -1 +0551234567", "-1.5"];
  const block = fc.oneof(
    fc.constantFrom(...texts).map((s) => (s ? build.p(T(s)) : build.p())),
    fc
      .array(fc.constantFrom(...texts), { minLength: 1, maxLength: 3 })
      .map((s) => ul(...s.map((x) => li(x ? build.p(T(x)) : build.p())))),
  );
  const edit = fc.tuple(fc.nat(), fc.nat(), fc.constantFrom("del", "س", "x", "1", "split", "undo"));

  it("are the ones a fresh reading of the document gives", async () => {
    const e = await mk([]);
    await fc.assert(
      fc.asyncProperty(
        fc.array(block, { minLength: 1, maxLength: 7 }),
        fc.array(edit, { minLength: 1, maxLength: 8 }),
        async (blocks, edits) => {
          e.setContent(build.doc(...blocks));
          for (const [a, b, what] of edits) {
            const size = e.tiptap.state.doc.content.size;
            e.tiptap.commands.setTextSelection({ from: a % size, to: b % size });
            const { $from, $to } = e.tiptap.state.selection;
            if (!$from.parent.isTextblock || !$to.parent.isTextblock) continue; // not one a user can make
            if (what === "del") e.tiptap.commands.deleteSelection();
            else if (what === "split") enter(e);
            else if (what === "undo") e.commands.undo();
            else e.tiptap.commands.insertContent(what);
            const state = e.tiptap.state;
            const fresh = directionMarks(e.tiptap.view)(state);
            const seen = [...e.tiptap.view.dom.querySelectorAll('[data-auto-dir], bdi[dir="ltr"]')]
              .length;
            const runs = [...e.tiptap.view.dom.querySelectorAll('bdi[dir="ltr"]')];
            expect([...marks(e), ...runs.map((run) => `bdi:${run.textContent}`)].sort()).toEqual(
              describeMarks(fresh, state.doc).sort(),
            );
            expect(seen).toBe(fresh.find().length);
          }
        },
      ),
    );
  });
});

describe("EC-BID-12 what is typed for a menu is not a word of the page yet", () => {
  const type = (e: SatrainEditor, text: string): void => {
    for (const char of text) e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(char));
  };

  it("a Latin query in an Arabic page stays on the right, and an Arabic one in a Latin page on the left", async () => {
    for (const [word, query, way] of [
      ["مرحبا", "/he", "rtl"],
      ["hello", "/عنو", "ltr"],
    ] as const) {
      const e = await mk([build.p(T(word)), build.p(), build.p()]);
      caret(e, 8);
      type(e, query);
      const line = e.tiptap.view.dom.children[1];
      expect(line?.textContent).toBe(query);
      expect(line?.getAttribute("data-auto-dir")).toBe(way);
      expect(line?.hasAttribute("data-auto-lines")).toBe(true);
      // Escape: the words stay, as words, and read their own way.
      e.trigger.close();
      expect(line?.getAttribute("data-auto-dir")).toBe(way === "rtl" ? "ltr" : "rtl");
      expect(line?.hasAttribute("data-auto-lines")).toBe(false);
    }
  });

  it("letters in front of it still decide", async () => {
    const e = await mk([build.p(T("مرحبا")), build.p(T("hello "))]);
    caret(e, 14);
    type(e, "/عنو");
    expect(e.trigger.current()?.query).toBe("عنو");
    expect(flows(e)[1]).toBe("ltr");
  });
});

describe("EC-BID-16 what reads from the left stays so in a line that reads from the right", () => {
  const link = (words: string, href: string): JSONObject => ({
    type: "text",
    text: words,
    marks: [{ type: "link", attrs: { href } }],
  });
  const runs = (e: SatrainEditor): (string | null)[][] =>
    [...e.tiptap.view.dom.children].map((block) =>
      [...block.querySelectorAll('bdi[dir="ltr"]')].map((run) => run.textContent),
    );

  it("isolates phone numbers, signed amounts, dates and links without Arabic words", async () => {
    const e = await mk([
      build.p(T("اتصل على +966 55 123 4567 أو 055-123-4567 الآن")),
      build.p(T("الفرق -45.25 ريال، +12.5% منذ 2026-12-24.")),
      build.p(T("انظر "), link("https://example.com/a/", "https://example.com/a/"), T(" الآن")),
      build.p(link("الموقع", "https://example.com/")),
      build.p(T("+966 55 123 4567")),
    ]);
    expect(runs(e)).toEqual([
      ["+966 55 123 4567", "055-123-4567"],
      ["-45.25", "+12.5%", "2026-12-24"],
      ["https://example.com/a/"],
      [],
      ["+966 55 123 4567"],
    ]);
    // Kept out of the document, and said by the HTML of a line that is Arabic by itself (`static-reading.test.ts`).
    expect(JSON.stringify(e.getJSON())).not.toContain("bdi");
  });

  it("leaves alone what follows the line: ranges, lists of numbers, scores, and every line that reads from the left", async () => {
    const e = await mk([
      build.p(T("من 10 - 20 في 2024 2025 2026، النتيجة 3-2 و C-3 و 5+3")),
      build.p(T("Call +966 55 123 4567 or -45.25")),
      build.p(T("-45.25")),
    ]);
    expect(runs(e)).toEqual([[], [], []]);
  });
});
