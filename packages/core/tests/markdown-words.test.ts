// @vitest-environment jsdom
import { MarkdownManager } from "@tiptap/markdown";
import { describe, expect, it } from "vitest";
import { createContentEngine, defineNestedEditorBlock, type JSONObject } from "../src/index.ts";

const card = defineNestedEditorBlock({
  id: "noteCard",
  storage: { kind: "attr" },
  editor: { preset: "comment" },
});
const engine = createContentEngine({
  preset: "document",
  extend: [card],
  features: { noteLink: true, tag: true, due: true, island: true, comment: true },
});
const markdown = (json: JSONObject): string => engine.toMarkdown(engine.load(json).json).output;
const read = (text: string): JSONObject => engine.load(text, "markdown").json;

const OURS = /^(?:<!-- pagebreak -->|<br>)/;
/** What another reader of Markdown takes for a tag; a page break and a line break in a cell are ours. */
function tagsIn(text: string): string[] {
  const marked = new MarkdownManager().instance;
  const found: string[] = [];
  marked.walkTokens(marked.lexer(text), (token) => {
    if (token.type === "html" && !OURS.test(token.raw)) found.push(token.raw);
  });
  return found;
}

const TAG = "<img src=x onerror=alert(1)>";
const VALUES = [
  TAG,
  `https://a.example/) ${TAG}`,
  `x" ) ${TAG}`,
  `x"\n\n${TAG}`,
  `x\n$$\n${TAG}`,
  `img/src=x/onerror=alert(1)`,
];
const p = (...content: JSONObject[]): JSONObject => ({ type: "paragraph", content });
const text = (words: string, marks?: JSONObject[]): JSONObject => ({
  type: "text",
  text: words,
  ...(marks ? { marks } : {}),
});

describe("EC-SEC-25 · words of a document are words in its Markdown", () => {
  const { nodes, marks } = engine.compiled.schema;

  it("in every attribute of every block, inline part and mark", () => {
    const wrong: string[] = [];
    const look = (where: string, node: JSONObject): void => {
      const written = markdown({ type: "doc", content: [node, p(text("after"))] });
      if (tagsIn(written).length > 0) wrong.push(`${where}: ${written}`);
    };
    for (const type of Object.values(nodes)) {
      const names = Object.keys(type.spec.attrs ?? {}).filter((name) => name !== "id");
      for (const value of VALUES) {
        // One attribute at a time, and all of them together: many are only written beside another one.
        const sets = [...names.map((n) => [n]), names].map((set) =>
          Object.fromEntries(set.map((name) => [name, value])),
        );
        for (const attrs of sets) {
          const kept: JSONObject = { type: type.name, attrs };
          if (type.isTextblock) kept["content"] = [text(value)];
          else if (!type.isLeaf) kept["content"] = [p(text(value))];
          look(type.name, type.isInline ? p(kept) : kept);
        }
      }
    }
    for (const type of Object.values(marks))
      for (const value of VALUES) {
        const attrs = Object.fromEntries(
          Object.keys(type.spec.attrs ?? {}).map((name) => [name, value]),
        );
        look(type.name, p(text(`w ${value}`, [{ type: type.name, attrs }])));
      }
    expect(wrong).toEqual([]);
  });

  it("in a card with a document of its own, and in code with fences of both kinds", () => {
    const doc = { type: "doc", content: [p(text(`a ${TAG}`))] };
    expect(
      tagsIn(markdown({ type: "doc", content: [{ type: "noteCard", attrs: { doc } }] })),
    ).toEqual([]);
    const code = `\`\`\`\n~~~\n${TAG}\n~~~~~\n${TAG}`;
    const page = { type: "doc", content: [{ type: "codeBlock", content: [text(code)] }] };
    const written = markdown(page);
    expect(tagsIn(written)).toEqual([]);
    expect(read(written)).toMatchObject(page);
  });

  it("honest addresses, titles, names and formulas come back as they were", () => {
    for (const href of [
      "https://a.example/wiki/A_(b)",
      "https://a.example/wiki/A_(b)_c)",
      "https://a.example/a?b=1&c=(2",
      "https://a.example/*x*_y_",
    ]) {
      const link = { type: "link", attrs: { href, title: 'The "first" \\ one' } };
      expect(read(markdown({ type: "doc", content: [p(text("w", [link]))] }))).toMatchObject({
        content: [{ content: [{ text: "w", marks: [link] }] }],
      });
      const image = { type: "image", attrs: { src: href, title: 'A "b"' } };
      expect(read(markdown({ type: "doc", content: [image] }))).toMatchObject({ content: [image] });
    }
    const mention = { kind: "user", targetId: "1", label: "Ada [x] <y>" };
    expect(
      read(markdown({ type: "doc", content: [p({ type: "mention", attrs: mention })] })),
    ).toMatchObject({ content: [{ content: [{ type: "mention", attrs: mention }] }] });
    for (const latex of ["1 < 2", "x^2 \\le 5", "\\text{a} \\\\ b"])
      expect(
        read(markdown({ type: "doc", content: [{ type: "mathBlock", attrs: { latex } }] })),
      ).toMatchObject({ content: [{ type: "mathBlock", attrs: { latex } }] });
  });
});
