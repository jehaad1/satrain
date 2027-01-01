// @vitest-environment jsdom
import { MarkdownManager } from "@tiptap/markdown";
import { describe, expect, it } from "vitest";
import { createContentEngine, type JSONObject } from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks" });
interface Found {
  text: string;
  readonly marks: Record<string, number>;
  readonly types: Record<string, number>;
}
function read(markdown: string): Found & { ms: number } {
  const start = performance.now();
  const { json } = engine.load(markdown, "markdown");
  const found: Found = { text: "", marks: {}, types: {} };
  const walk = (node: JSONObject): void => {
    const type = String(node["type"]);
    found.types[type] = (found.types[type] ?? 0) + 1;
    if (typeof node["text"] === "string") found.text += node["text"];
    for (const mark of (node["marks"] as JSONObject[] | undefined) ?? []) {
      const name = String(mark["type"]);
      found.marks[name] = (found.marks[name] ?? 0) + 1;
    }
    for (const child of (node["content"] as JSONObject[] | undefined) ?? []) walk(child);
  };
  walk(json);
  return { ...found, ms: performance.now() - start };
}

describe("EC-SEC-24 · Markdown is read in a time that follows its length", () => {
  const signs: Record<string, string> = { star: "*a ", stars: "**a *b ", low: " _a", wave: "~~a " };
  for (const [name, sign] of Object.entries(signs))
    it(`a long paragraph of signs without an end keeps every word: ${name}`, () => {
      const long = sign.repeat(Math.ceil(35_000 / sign.length)).trim();
      const got = read(`${long}\n\nAfter it **bold** and *more*.`);
      expect(got.ms).toBeLessThan(5000);
      expect(got.text).toBe(`${long}After it bold and more.`);
      expect(got.marks).toEqual({ bold: 1, italic: 1 });
    }, 120_000);

  it("a long table, a long paragraph and a long list keep all they have", () => {
    const row = (i: number): string =>
      `| **n${i}** and *m* | snake_case_name_${i} | 5 * ${i} * 2, *.ts | [w](https://example.com/${i}) \`a*b\` |`;
    const rows = Array.from({ length: 3000 }, (_, i) => row(i));
    const table = read(["| a | b | c | d |", "| - | - | - | - |", ...rows].join("\n"));
    expect(table.types["tableRow"]).toBe(3001);
    expect(table.marks).toEqual({ bold: 3000, italic: 3000, link: 3000, code: 3000 });

    const lines = Array.from({ length: 5000 }, (_, i) => `**Name ${i}:** some words, *said*`);
    expect(read(lines.join("\n")).marks).toEqual({ bold: 5000, italic: 5000 });
    expect(read(lines.map((l) => `- ${l}`).join("\n")).marks).toEqual({ bold: 5000, italic: 5000 });
  }, 120_000);

  it("many short paragraphs are not read again for each of them", () => {
    const got = read(Array(10_000).fill("some short words").join("\n\n"));
    expect(got.types["paragraph"]).toBe(10_000);
    expect(got.ms).toBeLessThan(10_000);
  }, 240_000);

  it("a rule after a line of words still begins a block of its own", () => {
    expect(read("words\n$$\na^2\n$$\n\nmore").types).toMatchObject({ mathBlock: 1, paragraph: 2 });
    expect(read("words\n:::callout\ninside\n:::").types).toMatchObject({ callout: 1 });
    expect(read("- [ ] one\n- [x] two").types).toMatchObject({ taskItem: 2 });
  });

  it("an editor leaves the parser of the page as it was", () => {
    const shared = new MarkdownManager().instance.defaults;
    const before = JSON.stringify(shared.extensions ?? null);
    for (let i = 0; i < 3; i++)
      createContentEngine({ preset: "blocks" }).load("a **b**", "markdown");
    expect(JSON.stringify(shared.extensions ?? null)).toBe(before);
    expect(new MarkdownManager().instance.defaults.extensions?.block ?? []).toHaveLength(0);
  });
});
