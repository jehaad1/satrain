// @vitest-environment jsdom
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createContentEngine, type JSONObject } from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks" });
const page = (...content: JSONObject[]): JSONObject =>
  engine.load({ type: "doc", content }).json as JSONObject;
const text = (words: string): JSONObject => ({ type: "text", text: words });
const p = (...words: string[]): JSONObject => ({
  type: "paragraph",
  content: words.flatMap((w, i) => (i > 0 ? [{ type: "hardBreak" }, text(w)] : [text(w)])),
});
const written = (json: JSONObject): string => engine.toMarkdown(json).output;
const read = (markdown: string): JSONObject => engine.load(markdown, "markdown").json;
/** Names and words of a page, without ids and defaults. */
function plain(node: JSONObject): unknown {
  if (node["type"] === "text") return node["text"];
  const { start, type, latex } = (node["attrs"] ?? {}) as JSONObject; // as-ok: attributes of a node
  const own = [start !== 1 && start, type, latex].filter((v) => v);
  const children = ((node["content"] ?? []) as JSONObject[]).map(plain); // as-ok: children of a node
  return [node["type"], ...own, ...children];
}
const again = (json: JSONObject): unknown => plain(read(written(json)));

describe("EC-LSS-33 words of a page that look like Markdown", () => {
  const lines = [
    ...[
      "- a",
      "+ a",
      "* a",
      "-",
      "# a",
      "###### a",
      "#",
      "> a",
      "1. a",
      "1) a",
      "12.",
      "2026. A year",
    ],
    ...["---", "- - -", "***", "___", "| a | b |", "```", "~~~", "[ ] a", "- [ ] a", "====="],
    ...[
      "  a",
      "    a",
      "\ta",
      "$$",
      "$$x$$",
      "$a$",
      "$5-$x$",
      "US$",
      "Dr. Who",
      "No. 5",
      "ok. fine",
      "I. am",
    ],
    ...[
      "#tag",
      "-5",
      "+1 555",
      "1.5",
      "a - b",
      "a # b",
      "costs $5 and $10",
      "\\",
      "&#32;",
      "3 | 4",
      "x$$ y",
    ],
  ];
  it.each(lines)("%j stays a paragraph with these words", (words) => {
    const json = page(p(words), p("after"));
    expect(again(json)).toEqual(plain(json));
  });
  it.each(lines)("%j after a line break does too", (words) => {
    const json = page(p("before", words.trimStart()), p("after"));
    expect(again(json)).toEqual(plain(json));
  });
  it("also in an item, a task and a quote", () => {
    for (const words of ["1. a", "# a", "---", "- a"]) {
      const json = page(
        { type: "bulletList", content: [{ type: "listItem", content: [p(words)] }] },
        { type: "orderedList", content: [{ type: "listItem", content: [p(words)] }] },
        { type: "taskList", content: [{ type: "taskItem", content: [p(words)] }] },
        { type: "blockquote", content: [p(words)] },
      );
      expect(again(json)).toEqual(plain(json));
    }
  });
  it("whatever the signs are", () => {
    const sign = fc.constantFrom(..."-+*#>=|:$~`_[]()!.\\ 12ab&<\t");
    const line = fc.string({ unit: sign, minLength: 1, maxLength: 9 }).filter((l) => /\S$/.test(l));
    fc.assert(
      fc.property(fc.array(line, { minLength: 1, maxLength: 3 }), ([first = "a", ...rest]) => {
        const json = page(p(first, ...rest.map((l) => l.trimStart())), p("after"));
        expect(again(json)).toEqual(plain(json));
      }),
      { numRuns: Number(process.env["SATRAIN_RUNS"] ?? 300) },
    );
  });
  it("a heading that ends in a number sign keeps it", () => {
    for (const words of ["#", "C #", "C ##", "C#", "a # b"]) {
      const json = page({ type: "heading", attrs: { level: 2 }, content: [text(words)] });
      expect(again(json)).toEqual(plain(json));
    }
  });
  it("a cell keeps its spaces, also those that do not break", () => {
    const row = (type: string, ...words: string[]): JSONObject => ({
      type: "tableRow",
      content: words.map((w) => ({ type, content: [p(w)] })),
    });
    const json = page({
      type: "table",
      content: [row("tableHeader", "a  b", "10\u00a0km"), row("tableCell", "x   y", "z")],
    });
    expect(again(json)).toEqual(plain(json));
  });
  it("says it only where it is needed", () => {
    expect(written(page(p("Costs $5 and $10, see 1.5 - or #3")))).toBe(
      "Costs $5 and $10, see 1.5 - or #3",
    );
  });
});

describe("EC-LSS-34 numbered lists in Markdown", () => {
  it("no word is lost to a list that nobody wrote", () => {
    for (const words of ["Dr. Who", "No. 5 is alive", "St. Mary", "ok. fine", "a) first"])
      expect(plain(read(words))).toEqual(["doc", ["paragraph", words]]);
  });
  it("code in an item is the same however often it is saved", () => {
    const code = "if (a) {\n  b\n}";
    const block = { type: "codeBlock", content: [text(code)] };
    let json = page({
      type: "orderedList",
      attrs: { start: 9 },
      content: [
        { type: "listItem", content: [p("one"), block] },
        { type: "listItem", content: [p("two"), block] },
      ],
    });
    const first = plain(json);
    for (let i = 0; i < 4; i++) json = read(written(json));
    expect(plain(json)).toEqual(first);
  });
  it("begins at its number, also at 0", () => {
    for (const start of [0, 1, 7])
      expect(written(read(`${start}. a\n${start + 1}. b`))).toBe(`${start}. a\n${start + 1}. b`);
  });
  it("letters and Roman numbers are written as numbers, and the report says so", () => {
    const json = page({
      type: "orderedList",
      attrs: { type: "i" },
      content: [{ type: "listItem", content: [p("a")] }],
    });
    const { output, report } = engine.toMarkdown(json);
    expect(output).toBe("1. a");
    expect(JSON.stringify(report.losses)).toContain("type");
    const html = '<ol style="list-style-type: lower-alpha"><li>a</li></ol>';
    expect(plain(engine.load(html, "html").json)).toEqual([
      "doc",
      ["orderedList", "a", ["listItem", ["paragraph", "a"]]],
    ]);
    expect(plain(engine.load('<ol type="x"><li>a</li></ol>', "html").json)).toEqual([
      "doc",
      ["orderedList", ["listItem", ["paragraph", "a"]]],
    ]);
  });
});
