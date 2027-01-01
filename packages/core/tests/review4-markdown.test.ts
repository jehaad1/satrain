// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createContentEngine, type JSONObject } from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks" });

/** How many pieces of text carry each mark. */
function marksIn(markdown: string): Record<string, number> {
  const found: Record<string, number> = {};
  const walk = (node: JSONObject): void => {
    for (const mark of (node["marks"] as JSONObject[] | undefined) ?? []) {
      const name = String(mark["type"]);
      found[name] = (found[name] ?? 0) + 1;
    }
    for (const child of (node["content"] as JSONObject[] | undefined) ?? []) walk(child);
  };
  walk(engine.load(markdown, "markdown").json);
  return found;
}
const lines = (count: number, line: (i: number) => string): string =>
  Array.from({ length: count }, (_, i) => line(i)).join("\n");

describe("EC-SEC-24 · ordinary text without empty lines keeps its formatting", () => {
  it("a chat of 500 lines, some with a star or a low line that nothing closes", () => {
    const chat = lines(
      500,
      (i) =>
        `**Ada ${i}:** see [the page](https://a.example/${i}) and \`run\`${i % 5 === 0 ? " for 3 *4 or _private" : ""} please`,
    );
    expect(marksIn(chat)).toMatchObject({ bold: 500, link: 500, code: 500 });
  });

  it("a list of file names over 350 lines with bold words", () => {
    const files = lines(50, (i) => `file _name${i} and glob *.ts${i}, size 3 *4`);
    const words = lines(350, (i) => `**line ${i}** and a few more ordinary words to fill it`);
    expect(marksIn(`${files}\n${words}`)).toMatchObject({ bold: 350 });
  });

  it("far beyond the limit only emphasis stops: links and code are all there", () => {
    const chat = lines(
      3000,
      (i) => `**Ada ${i}:** see [the page](https://a.example/${i}) and \`run\`, 3 *4 or _private`,
    );
    expect(marksIn(`${chat}\n\nThen **bold**.`)).toMatchObject({ link: 3000, code: 3000 });
    expect(marksIn(`${chat}\n\nThen *so*.`)).toMatchObject({ italic: 1 });
  }, 60_000);

  it("what stands after a very long paragraph is read like everything else", () => {
    const long = lines(
      5000,
      (i) => `**Ada ${i}:** see [the page](https://a.example/${i}) and \`run\` please`,
    );
    expect(marksIn(`${long}\n\nLater a word in *italics*.`)).toMatchObject({ italic: 1 });
  }, 60_000);
});
