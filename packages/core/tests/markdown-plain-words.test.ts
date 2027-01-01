// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createContentEngine, type JSONObject } from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks" });
const text = (words: string, ...marks: string[]): JSONObject => ({
  type: "text",
  text: words,
  ...(marks.length > 0 ? { marks: marks.map((type) => ({ type })) } : {}),
});
const br: JSONObject = { type: "hardBreak" };
const p = (...content: JSONObject[]): JSONObject => ({ type: "paragraph", content });
const load = (...content: JSONObject[]): JSONObject => engine.load({ type: "doc", content }).json;
const write = (doc: JSONObject): string => engine.toMarkdown(doc).output;

/** Types, words and marks: ids and empty attributes left out. */
function bare(node: JSONObject): unknown {
  const marks = ((node["marks"] ?? []) as JSONObject[]).map((mark) => mark["type"]);
  if (node["type"] === "text") return [node["text"], ...marks];
  return { [String(node["type"])]: ((node["content"] ?? []) as JSONObject[]).map(bare) };
}
function comesBack(...content: JSONObject[]): void {
  const doc = load(...content);
  const md = write(doc);
  expect(bare(engine.load(md, "markdown").json), md).toEqual(bare(doc));
}

const WORDS = [
  "# 7",
  "#",
  "- 5 degrees",
  "-",
  "+ one",
  "1. May",
  "12) twelve",
  "---",
  "--",
  "- - -",
  "===",
  ":::",
  ":::callout",
  "$a$ and $b$",
  "$$a$$",
  "| a | b |",
  "--|--",
  "    four spaces",
  "\ta tab",
  "- [ ] a task",
  "> quoted",
];

describe("EC-LSS-33 · words that look like Markdown", () => {
  it.each(WORDS)("%j stays a paragraph", (words) => {
    comesBack(p(text(words)), p(text("next")));
    comesBack(p(text("first"), br, text(words.trimStart()), br, text("last")));
    comesBack(p(text(words.trim(), "bold"), text(" x")));
  });

  it.each(WORDS)("%j stays as it is in lists, quotes, boxes, headings and cells", (words) => {
    const inner = p(text(words.trimStart()));
    comesBack({ type: "bulletList", content: [{ type: "listItem", content: [inner] }] });
    comesBack({ type: "blockquote", content: [inner, p(text("b"))] });
    comesBack({ type: "callout", attrs: { variant: "neutral" }, content: [inner, p(text("b"))] });
    comesBack({ type: "heading", attrs: { level: 2 }, content: [text(words.trimStart())] });
    const cell = (type: string, block: JSONObject): JSONObject => ({ type, content: [block] });
    comesBack({
      type: "table",
      content: [
        { type: "tableRow", content: [cell("tableHeader", inner), cell("tableHeader", inner)] },
        { type: "tableRow", content: [cell("tableCell", inner), cell("tableCell", inner)] },
      ],
    });
  });

  it("writes nothing extra for sums, prices and dashes in a line", () => {
    for (const words of ["$5 and $10", "a - b", "3 + 4 = 7", "C#", "1.5 km", "#tag", "a | b", "-5"])
      expect(write(load(p(text(words)))).trim()).toBe(words);
  });

  it("keeps signs of money apart from formulas and code", () => {
    comesBack(p(text("costs "), text("$5", "bold"), text(" or 5$, "), text("$x$", "code")));
    comesBack(p(text("from "), text("$5", "bold"), text(" to "), text("$6", "italic"), text(".")));
    comesBack(
      p(text("5$ "), { type: "mathInline", attrs: { latex: "a+b" } }, text(" and $c$ as words")),
    );
  });

  it("keeps the lines of a heading together", () => {
    comesBack({ type: "heading", attrs: { level: 1 }, content: [text("one"), br, text("two")] });
  });

  it("keeps empty lines in a paragraph", () => {
    comesBack(p(text("one"), br, br, text("two")));
  });

  it.each([
    ["Note:", "words"],
    ["ملاحظة:", "النص"],
    ["كلمة،", "كلمة"],
    ["(a)", "b"],
    ["a 😀", "b"],
  ])("%s in bold with letters right behind it stays bold", (bold, after) => {
    comesBack(p(text(bold, "bold"), text(after)));
    comesBack(p(text(after), text(bold, "bold")));
  });

  it("reads bold words behind a backslash and an emoji", () => {
    const { json } = engine.load("a \\😀 **bold** and ~~old~~ words", "markdown");
    expect(bare(json)).toEqual({
      doc: [
        { paragraph: [["a \\😀 "], ["bold", "bold"], [" and "], ["old", "strike"], [" words"]] },
      ],
    });
  });

  it.each(["bulletList", "orderedList", "taskList"])("keeps the lines of an item in %s", (type) => {
    const item = type === "taskList" ? "taskItem" : "listItem";
    const lines = p(text("one"), br, text("two"), br, br, text("- three"));
    comesBack({
      type,
      content: [
        { type: item, content: [lines, p(text("next"))] },
        { type: item, content: [p(text("b"))] },
      ],
    });
  });
});
