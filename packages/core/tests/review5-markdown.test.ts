// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { createContentEngine, type JSONObject } from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks" });
const node = (type: string, content?: JSONObject[], attrs?: JSONObject): JSONObject => ({
  type,
  ...(attrs ? { attrs } : {}),
  ...(content ? { content } : {}),
});
const text = (words: string): JSONObject => ({ type: "text", text: words });
const br = node("hardBreak");
const p = (...content: (string | JSONObject)[]): JSONObject =>
  node(
    "paragraph",
    content.map((c) => (typeof c === "string" ? text(c) : c)),
  );
const page = (...content: JSONObject[]): JSONObject => engine.load(node("doc", content)).json;
const written = (json: JSONObject): string => engine.toMarkdown(json).output;
const read = (markdown: string): JSONObject => engine.load(markdown, "markdown").json;
const contentOf = (json: JSONObject): JSONObject[] => (json["content"] ?? []) as JSONObject[]; // as-ok: children of a node

/** Names and words, without ids and defaults. */
const plain = (json: JSONObject): unknown =>
  json["type"] === "text" ? json["text"] : [json["type"], ...contentOf(json).map(plain)];
/** Every letter of the page; where a line ends says nothing here. */
const letters = (json: JSONObject): string =>
  (json["type"] === "text" ? String(json["text"]) : contentOf(json).map(letters).join("")).replace(
    /\s/g,
    "",
  );

describe("EC-LSS-33 words that look like Markdown", () => {
  it.each(["- a", "# a", "===", "| - |"])(
    "%j below an empty line of the same paragraph gets no sign more",
    (words) => {
      let json = page(p("a", br, br, words), p("after"));
      const before = letters(json);
      for (let i = 0; i < 3; i++) json = read(written(json));
      expect(letters(json)).toBe(before);
    },
  );

  it("many empty lines take no longer each than a few", () => {
    const time = (count: number): number => {
      const json = page(p("a", ...Array.from({ length: count }, () => br), "b"));
      const start = performance.now();
      written(json);
      return performance.now() - start;
    };
    time(1000);
    const [few, many] = [Math.min(time(2000), time(2001)), Math.min(time(8000), time(8001))];
    expect(many / few).toBeLessThan(10); // four times as many
  });

  it.each(["$a $$b", "$HOME and $$PATH", "$5 $$a", "$1$2$x"])(
    "%j is no formula afterwards",
    (words) => {
      const json = page(p(words));
      expect(plain(read(written(json)))).toEqual(plain(json));
    },
  );

  it("a task with a line break keeps what stands under it", () => {
    const code = node("codeBlock", [text("code")]);
    const item = node("taskItem", [p("buy", br, "milk"), code], { checked: true });
    const json = page(node("taskList", [item]));
    expect(letters(read(written(json)))).toBe(letters(json));
  });
});

describe("EC-LSS-33 code whose fence does not begin the line", () => {
  it.each([
    ["alone on the page", "before\n\n  ```sh\n  npm x\n  ```\n\nafter"],
    ["with waves", " ~~~\n npm x\n ~~~"],
    ["in a quote", "> a\n>\n>  ```\n>  npm x\n>  ```"],
    ["in a numbered item, four spaces in", "1. a:\n\n    ```sh\n    npm x\n    ```\n\n2. b"],
    ["in a bulleted item, four spaces in", "- a:\n\n    ```sh\n    npm x\n    ```\n\n- b"],
    ["in a task, four spaces in", "- [ ] a:\n\n    ```sh\n    npm x\n    ```\n\n- [ ] b"],
  ])("%s: it is read", (_, markdown) => {
    expect(letters(read(markdown))).toContain("npmx");
  });
});

describe("EC-LSS-34 numbered lists in Markdown", () => {
  const item = (...content: JSONObject[]): JSONObject => node("listItem", content);
  it.each([
    ["nothing", []],
    ["code", [node("codeBlock", [text("code")])]],
    ["a quote", [node("blockquote", [p("quote")])]],
    ["a heading", [node("heading", [text("title")], { level: 2 })]],
    ["a list", [node("bulletList", [item(p("inner"))])]],
  ])("the first item has no words of its own and holds %s: it is a list again", (_, blocks) => {
    const json = page(node("orderedList", [item(node("paragraph"), ...blocks), item(p("b"))]));
    expect(plain(read(written(json)))).toEqual(plain(json));
  });

  it("a list of somebody else that begins with code is a list after a save, too", () => {
    const json = read("1. ```js\n   a\n   ```\n2. b");
    expect(plain(json)).toEqual([
      "doc",
      [
        "orderedList",
        ["listItem", ["paragraph"], ["codeBlock", "a"]],
        ["listItem", ["paragraph", "b"]],
      ],
    ]);
    expect(plain(read(written(json)))).toEqual(plain(json));
  });

  it("a box in a numbered list is not dropped", () => {
    const json = JSON.stringify(read("1. [ ] a\n2. [x] b"));
    expect(json.includes("[x]") || json.includes('"checked":true')).toBe(true);
  });
});
