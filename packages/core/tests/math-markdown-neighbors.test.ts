import { expect, it } from "vitest";
import { createContentEngine } from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks" });
const math = (latex: string) => ({ type: "mathInline", attrs: { latex } });
const text = (words: string) => ({ type: "text", text: words });

it("EC-LSS-37 a digit right behind a formula leaves the formula as it is", () => {
  const { json } = engine.load({
    type: "doc",
    content: [{ type: "paragraph", content: [math("x"), text("1 and "), math("y"), text("٢")] }],
  });
  const written = engine.toMarkdown(json).output;
  const again = engine.load(written, "markdown").json;
  expect(engine.toMarkdown(again).output).toBe(written);
  expect(JSON.stringify(again), written).toContain('"latex":"x"');
  expect(JSON.stringify(again)).toContain('"text":"1 and "');
});

it("EC-LSS-37 two formulas on one line are not one", () => {
  const { json } = engine.load("$$a$$ and $$b$$\n\n$$c$$\n\n$$\nd\n$$", "markdown");
  const kinds = (json["content"] as { type: string; attrs: { latex?: string } }[]).map(
    ({ type, attrs }) => attrs.latex ?? type,
  );
  expect(kinds).toEqual(["paragraph", "c", "d"]);
  expect(JSON.stringify(json)).toMatch(/"latex":"a".*" and ".*"latex":"b"/);
  expect(JSON.stringify(json)).not.toContain("$");
});

it.each(["$$a$$ and $$b$$", "so $$a$$", "$$a$$", "$$$a$$$"])(
  "EC-LSS-37 the words %s stay words",
  (words) => {
    const { json } = engine.load({
      type: "doc",
      content: [{ type: "paragraph", content: [text(words)] }],
    });
    const written = engine.toMarkdown(json).output;
    expect(JSON.stringify(engine.load(written, "markdown").json), written).toContain(words);
  },
);
