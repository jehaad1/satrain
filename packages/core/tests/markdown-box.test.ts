// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createContentEngine, type JSONObject } from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks" });
const read = (md: string): JSONObject => engine.load(md, "markdown").json;
/** The blocks as one line: `callout(paragraph:a) paragraph:b`. */
function shape(node: JSONObject): string {
  const kids = (node["content"] ?? []) as JSONObject[];
  if (node["type"] === "text") return String(node["text"]);
  if (node["type"] === "hardBreak") return "|";
  const inline = kids.length === 0 || kids[0]?.["type"] === "text";
  const inner = kids.map(shape).join(inline ? "" : " ");
  return node["type"] === "doc" ? inner : `${node["type"]}${inline ? `:${inner}` : `(${inner})`}`;
}
const text = (words: string): JSONObject => ({ type: "text", text: words });
const p = (words: string): JSONObject => ({ type: "paragraph", content: [text(words)] });

describe("EC-LSS-35 · a box in Markdown", () => {
  it.each([
    ["a line right under it", ":::callout\na\n:::\nafter", "callout(paragraph:a) paragraph:after"],
    [
      "a line of words before it",
      "words\n:::callout\na\n\nb\n:::\nafter\n",
      "paragraph:words callout(paragraph:a paragraph:b) paragraph:after",
    ],
    ["a heading right under it", ":::callout\na\n:::\n# Next", "callout(paragraph:a) heading:Next"],
    [
      "a box right under it",
      ":::callout\na\n:::\n:::callout\nb\n:::",
      "callout(paragraph:a) callout(paragraph:b)",
    ],
    [
      "two ends one under the other",
      ":::callout\n:::callout\na\n:::\n:::\nafter",
      "callout(callout(paragraph:a)) paragraph:after",
    ],
    [
      "Windows line ends",
      ":::callout\r\na\r\n:::\r\nafter",
      "callout(paragraph:a) paragraph:after",
    ],
    [
      "code with the sign of its end",
      ":::callout\n```\n:::\n```\nb\n:::\nafter",
      "callout(codeBlock:::: paragraph:b) paragraph:after",
    ],
    [
      "code that nothing ends",
      ":::callout\n```\na\n:::\n\nafter",
      "callout(codeBlock:a) paragraph:after",
    ],
  ])("with %s loses no words", (_name, md, expected) => {
    expect(shape(read(md))).toBe(expected);
  });

  it("without an end stays as it is written", () => {
    expect(engine.toText(read(":::callout\nwords"))).toContain(":::callout");
    expect(engine.toText(read(":::callout\nwords"))).toContain("words");
  });

  it.each([
    ["code that shows a box", { type: "codeBlock", content: [text(":::callout\na\n:::")] }],
    ["code with a fence and an end", { type: "codeBlock", content: [text("```\n:::\n```")] }],
    ["the words of an end", p(":::")],
    ["the words of a beginning", p(":::callout")],
  ])("gives back %s", (_name, inner) => {
    for (const box of [
      { type: "callout", attrs: { variant: "neutral" }, content: [inner, p("last")] },
      {
        type: "toggle",
        content: [
          { type: "toggleSummary", content: [text("head")] },
          { type: "toggleContent", content: [inner, p("last")] },
        ],
      },
    ]) {
      const doc = engine.load({ type: "doc", content: [box, p("after")] }).json;
      expect(shape(read(engine.toMarkdown(doc).output))).toBe(shape(doc));
    }
  });

  it("does not slow down with many that nothing ends", () => {
    const start = performance.now();
    read(":::callout\nwords\n\n".repeat(4000));
    expect(performance.now() - start).toBeLessThan(1500);
  });
});
