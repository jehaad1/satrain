// @vitest-environment jsdom
import fc from "fast-check";
import { expect, it } from "vitest";
import { createContentEngine, type JSONObject } from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks" });
const PIECES =
  'a|b| | |word|1|.|)|-|+|#|=|:|:::|$|$x$|*|_|~|`|[|]|(|<|>|&|\\|!| http://a.b/c_d|/|كلمة|، |callout|@|{|}|%|^|"|😀|&amp;|[ ]|---|```'
    .split("|")
    .concat("|");
const words = fc
  .array(fc.constantFrom(...PIECES), { minLength: 1, maxLength: 7 })
  .map((pieces) => pieces.join(""));
const marks = fc.constantFrom("", "", "", "code", "bold", "italic", "strike");
/** Words, some of them with a mark, and breaks. Two marks never touch: Markdown has no way to write each of those. */
const inline = fc
  .array(fc.oneof({ weight: 5, arbitrary: fc.tuple(words, marks) }, fc.constant(null)), {
    minLength: 1,
    maxLength: 4,
  })
  .map((parts) =>
    parts.map((part, i): JSONObject => {
      if (!part) return { type: "hardBreak" };
      const type = parts[i - 1]?.[1] ? "" : part[1];
      return { type: "text", text: part[0], ...(type ? { marks: [{ type }] } : {}) };
    }),
  );
const paragraph = inline.map((content): JSONObject => ({ type: "paragraph", content }));
const paragraphs = fc.array(paragraph, { minLength: 1, maxLength: 3 });
const list = (type: string, item: string): fc.Arbitrary<JSONObject> =>
  paragraphs.map((all) => ({ type, content: all.map((p) => ({ type: item, content: [p] })) }));

const LISTS = [
  ["bulletList", "listItem"],
  ["orderedList", "listItem"],
  ["taskList", "taskItem"],
] as const;
const code = words.map((text) => ({
  type: "codeBlock",
  content: [{ type: "text", text: `${text}\n\t:::\n\n  \t${text}\tend` }],
}));
const cell = (type: string) =>
  words.map((text) => ({
    type,
    content: [{ type: "paragraph", content: [{ type: "text", text }] }],
  }));
const table = fc.tuple(cell("tableHeader"), cell("tableCell")).map((cells) => ({
  type: "table",
  content: cells.map((one) => ({ type: "tableRow", content: [one] })),
}));
const isListLike = (block: JSONObject, before: JSONObject | undefined): boolean =>
  String(block["type"]).endsWith("List") && block["type"] === before?.["type"];
/** Items with an empty line of their own, and with other blocks under it: lists in lists, code, tables. */
const deepList = (depth: number): fc.Arbitrary<JSONObject> => {
  const empty = fc.constant<JSONObject>({ type: "paragraph" });
  const quote = paragraphs.map((content) => ({ type: "blockquote", content }));
  const note = paragraphs.map((content) => ({
    type: "callout",
    attrs: { variant: "neutral" },
    content,
  }));
  const info = paragraphs.map((content) => ({ type: "callout", content }));
  const under: fc.Arbitrary<JSONObject>[] = [
    paragraph,
    empty,
    code,
    table,
    quote,
    note,
    info,
    fc.constant({ type: "divider" }),
    fc.constantFrom("", "a^2", "x\n\ty").map((latex) => ({ type: "mathBlock", attrs: { latex } })),
  ];
  if (depth > 0) under.push(deepList(depth - 1), deepList(depth - 1));
  const line = fc.oneof({ weight: 2, arbitrary: paragraph }, empty);
  const content = fc
    .tuple(line, fc.array(fc.oneof(...under), { maxLength: 2 }))
    // Two lists of one kind with nothing between them are one list in Markdown, with the same items.
    .map(([first, rest]) => [first, ...rest.filter((b, i) => !isListLike(b, rest[i - 1]))]);
  return fc
    .tuple(
      fc.constantFrom(...LISTS),
      fc.array(content, { minLength: 1, maxLength: 3 }),
      fc.constantFrom(1, 1, 3),
    )
    .map(([[type, item], items, start]) => ({
      type,
      ...(type === "orderedList" ? { attrs: { start } } : {}),
      content: items.map((inner) => ({ type: item, content: inner })),
    }));
};
const block: fc.Arbitrary<JSONObject> = fc.oneof(
  paragraph,
  inline.map((content) => ({ type: "heading", attrs: { level: 2 }, content })),
  list("bulletList", "listItem"),
  list("orderedList", "listItem"),
  list("taskList", "taskItem"),
  paragraphs.map((content) => ({ type: "blockquote", content })),
  paragraphs.map((content) => ({ type: "callout", attrs: { variant: "neutral" }, content })),
  words.map((text) => ({
    type: "codeBlock",
    content: [{ type: "text", text: `${text}\n:::\n${text}` }],
  })),
  fc.tuple(words, paragraphs).map(([text, content]) => ({
    type: "toggle",
    content: [
      { type: "toggleSummary", content: [{ type: "text", text }] },
      { type: "toggleContent", content },
    ],
  })),
);

/** Kinds of blocks and their words. Spaces at the edges of a line are not part of Markdown. */
const shape = (node: JSONObject): string => {
  if (node["type"] === "text") return String(node["text"]);
  if (node["type"] === "hardBreak") return "\n";
  const inner = ((node["content"] ?? []) as JSONObject[]).map(shape).join("");
  return `${node["type"]}⟨${inner.replace(/[ \u00a0]+/g, " ").replace(/ ?([\n⟨⟩]) ?/g, "$1")}⟩`;
};

const RUNS = Number(process.env["RUNS"] ?? 300);
const SEED = process.env["SEED"] ? { seed: Number(process.env["SEED"]) } : {};

it("EC-LSS-36 a list with anything in its items is the same list after Markdown", () => {
  fc.assert(
    fc.property(deepList(2), (first) => {
      const last = { type: "paragraph", content: [{ type: "text", text: "last" }] };
      const { json: doc, issues } = engine.load({ type: "doc", content: [first, last] });
      expect(issues, "every block is one this editor has").toEqual([]);
      const written = engine.toMarkdown(doc).output;
      expect(shape(engine.load(written, "markdown").json), written).toBe(shape(doc));
    }),
    { numRuns: RUNS, ...SEED },
  );
}, 60_000);

it("EC-LSS-36 any words in any block are the same words in the same block after Markdown", () => {
  fc.assert(
    fc.property(fc.tuple(block, words, block), ([first, between, last]) => {
      const middle = { type: "paragraph", content: [{ type: "text", text: `m ${between}` }] };
      const { json: doc, issues } = engine.load({ type: "doc", content: [first, middle, last] });
      expect(issues, "every block is one this editor has").toEqual([]);
      const written = engine.toMarkdown(doc).output;
      expect(shape(engine.load(written, "markdown").json), written).toBe(shape(doc));
    }),
    { numRuns: RUNS, ...SEED },
  );
}, 60_000);
