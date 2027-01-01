import { describe, expect, it } from "vitest";
import { cleanAnswer } from "../src/clean-answer.ts";
import { cleanCompletion } from "../src/index.ts";
import { readStructured } from "../src/structured.ts";

const clean = (raw: string, original = "", done = true): string =>
  cleanAnswer(raw, { done, original });

describe("EC-AI-15 what models put around an answer", () => {
  it.each([
    ["Sure! Here is the rewritten text:\n\nShort books.", "Short books."],
    ["Here's a shorter version:\n\nShort books.", "Short books."],
    ["بالتأكيد! إليك النص:\n\nكتب قصيرة.", "كتب قصيرة."],
    ["إليك النص بعد التصحيح:\nكتب قصيرة.", "كتب قصيرة."],
    ["```markdown\n# Title\n\nText\n```", "# Title\n\nText"],
    ["```\n- a\n- b\n```", "- a\n- b"],
    ['"Short books."', "Short books."],
    ["«كتب قصيرة»", "كتب قصيرة"],
    ["<think>\nhm\n</think>\n\nShort books.", "Short books."],
    ["<!--id:abcdefabcdef-->\nShort books.", "Short books."],
    ["<document>\nShort books.\n</document>", "Short books."],
    ["one<br>two", "one\\\ntwo"],
    ["<u>one</u> <b>two</b>", "one **two**"],
    [
      "<details>\n<summary>More</summary>\n\nBody\n\n</details>",
      ":::toggle\n\n::summary More\n\nBody\n\n:::",
    ],
  ])("%j", (raw, wanted) => {
    expect(clean(raw)).toBe(wanted);
  });

  it.each([
    "Here are three reasons to read:\n\n- one",
    "Sure footing matters.\n\nMore.",
    '"Yes," she said, "and no."',
    "```js\nconst a = 1;\n```",
    "Use `<br>` and `<u>` in HTML.",
    "```html\n<b>x</b><br>\n```",
    "a < b and b > c",
  ])("leaves the answer itself alone: %j", (raw) => {
    expect(clean(raw)).toBe(raw);
  });

  it("leaves what the original had: its quotation marks, its fence, its greeting", () => {
    expect(clean('"New"', '"Old"')).toBe('"New"');
    expect(clean("```md\n# a\n```", "```md\n# b\n```")).toBe("```md\n# a\n```");
    expect(clean("Sure!\n\nI will come.", "Sure!\n\nI come.")).toBe("Sure!\n\nI will come.");
  });

  it("while it is still coming, half a mark is not shown", () => {
    expect(clean("Ask ⟦1: Sa", "", false)).toBe("Ask ");
    expect(clean("One <br", "", false)).toBe("One ");
    expect(clean("```markdown\n# Ti", "", false)).toBe("# Ti");
  });

  it("code: only the fence goes", () => {
    expect(
      cleanAnswer("```ts\nlet a = <b>1</b>;\n```", { done: true, original: "x", code: true }),
    ).toBe("let a = <b>1</b>;");
  });

  it("a suggestion does not say the sentence again, and is apart from it", () => {
    expect(cleanCompletion("I like small books because they fit.", "I like small books")).toBe(
      " because they fit.",
    );
    expect(cleanCompletion("They fit.", "I like small books.")).toBe(" They fit.");
    expect(cleanCompletion(" they fit", "small books ")).toBe("they fit");
  });
});

describe("EC-AI-16 an answer that is data", () => {
  const schema = {
    type: "object",
    properties: { n: { type: "integer" } },
    required: ["n"],
    additionalProperties: false,
  } as const;
  it("is read alone, in a fence and with words around it, and checked", () => {
    for (const raw of ['{"n":1}', '```json\n{"n":1}\n```', 'Here you go: {"n":1} Anything else?'])
      expect(readStructured(raw, schema)).toEqual({ ok: true, value: { n: 1 } });
    expect(readStructured('{"n":"1"}', schema)).toMatchObject({ ok: false });
    expect(readStructured("no", schema)).toEqual({
      ok: false,
      problems: ["The answer is not JSON."],
    });
  });
});
