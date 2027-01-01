// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { build, createContentEngine, createEditor, type JSONObject } from "../src/index.ts";
import { sliceText } from "../src/paste/copy.ts";

const T = build.text;
const engine = createContentEngine({ preset: "blocks" });
const load = (...content: JSONObject[]): JSONObject => engine.load({ type: "doc", content }).json;
const copied = (content: JSONObject): string => {
  const { tiptap } = createEditor({ preset: "blocks", content });
  return sliceText(tiptap.state.doc.slice(0));
};
const at = "https://example.com/";

describe("what has no letters of its own is not silent in plain text (EC-CPY-06)", () => {
  const sentence = load({
    type: "paragraph",
    content: [
      T("Ask "),
      { type: "mention", attrs: { kind: "user", targetId: "u1", label: "Sara" } },
      T(" for "),
      { type: "mathInline", attrs: { latex: "x^2" } },
      T(" "),
      { type: "emoji", attrs: { name: "smile", char: "😄" } },
    ],
  });
  const blocks = load(
    build.p(T("Before")),
    { type: "file", attrs: { src: `${at}a.pdf`, name: "a.pdf" } },
    { type: "bookmark", attrs: { url: at, title: "The site" } },
    { type: "bookmark", attrs: { url: at } },
    { type: "mathBlock", attrs: { latex: "E = mc^2" } },
    build.p(T("After")),
  );
  const words = `Before\n\na.pdf\n\nThe site\n\n${at}\n\nE = mc^2\n\nAfter`;

  it("in the plain text of a document", () => {
    expect(engine.toText(sentence)).toBe("Ask @Sara for x^2 😄");
    expect(engine.toText(blocks)).toBe(words);
  });

  it("in the plain text of a copy", () => {
    expect(copied(sentence)).toBe("Ask @Sara for x^2 😄");
    expect(copied(blocks)).toBe(words);
  });
});

describe("the words of media outlive another format (EC-MED-54)", () => {
  it("the title of a sound is in the HTML and comes back", () => {
    const html = engine.toHTML(
      load({ type: "audio", attrs: { src: `${at}s.mp3`, title: "Birds" } }),
    );
    expect(html).toContain('title="Birds"');
    const [back] = engine.load(html, "html").json["content"] as JSONObject[];
    expect(back?.["attrs"]).toMatchObject({ title: "Birds" });
  });

  it("Markdown keeps the caption of an embed and the name of a file that never went up", () => {
    const url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
    const embed = { type: "embed", attrs: { url }, content: [T("The [first] take")] };
    expect(engine.toMarkdown(load(embed)).output.trim()).toBe(`[The \\[first\\] take](${url})`);
    expect(engine.toMarkdown(load({ type: "embed", attrs: { url } })).output.trim()).toBe(
      `<${url}>`,
    );
    const lost = { type: "file", attrs: { name: "a_b.pdf" } };
    expect(engine.toMarkdown(load(lost)).output.trim()).toBe("a_b.pdf");
  });

  it("captions, titles and names come back from Markdown letter by letter", () => {
    const words = "_The_ [first] *take* of a_b `x` <i> ~~y~~ \\ z";
    const back = (node: JSONObject): string =>
      engine.toText(engine.load(engine.toMarkdown(load(node)).output, "markdown").json);
    for (const type of ["video", "audio", "embed"]) {
      const attrs = type === "embed" ? { url: `${at}x` } : { src: `${at}x.mp4` };
      expect(back({ type, attrs, content: [T(words)] }), type).toBe(words);
    }
    expect(back({ type: "audio", attrs: { src: `${at}s.mp3`, title: words } })).toBe(words);
    expect(back({ type: "file", attrs: { src: `${at}s.pdf`, name: words } })).toBe(words);
    expect(back({ type: "file", attrs: { name: words } })).toBe(words);
  });
});
