// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from "vitest";
import { codeTokens, guessLanguage } from "../src/features/code-block/colors.ts";
import { codeColorsChunk } from "../src/features/code-block/index.ts";
import { build, createEditor, type JSONObject } from "../src/index.ts";

const pieces = (text: string, language: string | null): string[] =>
  codeTokens(text, language).map((t) => `${t.kind}:${text.slice(t.from, t.to)}`);

describe("code colors", () => {
  it("reads TypeScript: words, strings, numbers, patterns, comments, names", () => {
    expect(pieces('const a = say("x", 12) / 2; // no', "ts")).toEqual([
      "keyword:const",
      "name:say",
      'string:"x"',
      "number:12",
      "number:2",
      "comment:// no",
    ]);
    expect(pieces("s.replace(/a[/]b/g, `t\n`)", "js")).toEqual([
      "name:replace",
      "string:/a[/]b/g",
      "string:`t\n`",
    ]);
  });
  it("keeps going in code that is half written", () => {
    expect(pieces('x = "open', "js")).toEqual(['string:"open']);
    expect(pieces("/* open\nlet", "js")).toEqual(["comment:/* open\nlet"]);
  });
  it("reads HTML with the script and style in it", () => {
    const got = pieces('<p class="a">let it</p><script>let b = 1</script><!-- c -->', "html");
    expect(got).toContain("property:class");
    expect(got).toContain("keyword:let");
    expect(got.filter((p) => p === "keyword:let")).toHaveLength(1); // the words of the page are words
    expect(got).toContain("comment:<!-- c -->");
  });
  it.each([
    ["json", '{ "a": [1, true] }', ['property:"a"', "number:1", "number:true"]],
    ["css", ".a { color: #fff; }", ["name:.a", "property:color", "number:#fff"]],
    [
      "py",
      "def go(x):\n  return 'y' # z",
      ["keyword:def", "name:go", "keyword:return", "string:'y'", "comment:# z"],
    ],
    ["sh", "npm install --save x # y", ["name:npm", "property:--save", "comment:# y"]],
    ["sql", "SELECT a FROM t", ["keyword:SELECT", "keyword:FROM"]],
    ["yaml", "name: x # y", ["property:name", "comment:# y"]],
    ["diff", "+ a\n- b", ["added:+ a", "removed:- b"]],
  ])("reads %s", (language, text, expected) => {
    expect(pieces(text, language)).toEqual(expected);
  });
  it.each([
    ["typescript", "const x = () => 1;"],
    ["python", "def go(x):\n    pass"],
    ["json", '{"a": 1}'],
    ["html", "<div>a</div>"],
    ["shell", "npm install x"],
    ["sql", "select a from b"],
    ["css", "a { color: red }"],
    [null, "Dear team, let us meet at 5 and go from there."],
    [null, ""],
  ])("takes code for %s when no language was chosen", (language, text) => {
    expect(guessLanguage(text)).toBe(language);
  });
  it("covers every character once, in order, whatever it is given", () => {
    const nasty = "`${a`}\\\"'/*//\n#{<a b='>\n\u0000😀 @x 0x 1e+ --y [z] $".repeat(40);
    for (const l of [
      "ts",
      "html",
      "css",
      "json",
      "py",
      "rb",
      "sh",
      "sql",
      "go",
      "rs",
      "php",
      "yml",
      "md",
      "diff",
    ]) {
      let at = 0;
      for (const t of codeTokens(nasty, l)) {
        expect(t.from).toBeGreaterThanOrEqual(at);
        expect(t.to).toBeGreaterThan(t.from);
        at = t.to;
      }
      expect(at).toBeLessThanOrEqual(nasty.length);
    }
  });
});

describe("colors in the editor", () => {
  beforeAll(async () => {
    await codeColorsChunk.load();
  });
  const mk = (...blocks: readonly JSONObject[]) => {
    const element = document.body.appendChild(document.createElement("div"));
    return createEditor({ preset: "blocks", element, content: build.doc(...blocks) });
  };
  const code = (language: string | null, text: string) =>
    build.node("codeBlock", language ? { language } : {}, build.text(text));

  it("colors the code, follows typing and a new language, and never stores anything", async () => {
    const e = mk(build.p(build.text("a")), code("js", "let a = 1"));
    const words = (): string[] =>
      [...document.body.querySelectorAll('[class^="satrain-code-"]')].map(
        (n) => n.textContent ?? "",
      );
    await Promise.resolve(); // the chunk is here: colored before the first frame
    expect(words()).toEqual(["let", "1"]);
    const at = e.blocks.list().find((b) => b.type === "codeBlock");
    e.selection.set((at?.pos ?? 0) + 1 + "let a = 1".length);
    e.commands.insertText("2;");
    expect(words()).toEqual(["let", "12"]);
    if (at) e.blocks.update(at.id, { attrs: { language: "json" } });
    expect(words()).toEqual(["let", "a", "12"]); // now read as JSON
    if (at) e.blocks.update(at.id, { attrs: { language: "diff" } });
    expect(words()).toEqual([]);
    expect(JSON.stringify(e.getJSON())).not.toContain("satrain-code-");
    expect(e.getHTML()).not.toContain("satrain-code-");
    e.destroy();
  });
});
