// @vitest-environment jsdom
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import {
  build,
  createContentEngine,
  createEditor,
  type JSONObject,
  readingFor,
  type SatrainEditor,
} from "../src/index.ts";
import { strongDir } from "../src/internal/lazy-marks.ts";

const T = build.text;
const engine = createContentEngine({ preset: "blocks" });
const open: SatrainEditor[] = [];
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});

const page = (html: string, dir: "ltr" | "rtl"): HTMLElement => {
  const el = new DOMParser().parseFromString(html, "text/html").body;
  el.dir = dir;
  return el;
};
async function editorPage(doc: JSONObject, dir: "ltr" | "rtl"): Promise<HTMLElement> {
  await import("../src/features/block-attrs/dir-auto-marks.ts");
  const el = document.createElement("div");
  document.body.append(el);
  const e = createEditor({ preset: "blocks", content: doc, dir });
  e.mount(el);
  open.push(e);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return e.tiptap.view.dom;
}

const TEXT = "p, h1, h2, h3, summary, .satrain-toggle__summary";
/** What the stylesheet makes of an element (`content.css`, `blocks.css`): its own word, its first letter, or its place. */
function wayOf(el: Element | null, root: Element): string {
  if (!el || el === root) return root.getAttribute("dir") ?? "ltr";
  const said = el.getAttribute("dir") ?? el.getAttribute("data-auto-dir");
  const around = said ?? wayOf(el.parentElement, root);
  if (!el.matches(TEXT) || el.hasAttribute("dir") || el.hasAttribute("data-auto-lines"))
    return around;
  return el.textContent ? (strongDir(el.textContent) ?? "ltr") : around;
}
/** Every line, list, item, quote and callout with the way it reads and the parts sealed off in it. */
const seen = (root: Element): string[] =>
  [...root.querySelectorAll(`${TEXT}, ul, ol, li, blockquote, .satrain-callout`)].map(
    (el) =>
      `${el.tagName} ${wayOf(el, root)}${
        el.matches(TEXT)
          ? ` ${JSON.stringify(el.textContent)} ${[...el.querySelectorAll('bdi[dir="ltr"]')].map((run) => run.textContent).join("|")}`
          : ""
      }`,
  );

const words = fc.constantFrom(
  ...[
    "",
    "12",
    "- 5",
    "abc",
    "مرحبا",
    "اتصل +966 55 123 4567 الآن",
    "+966 55 123 4567",
    "س -1.5",
    "Call 0551234567",
  ],
);
const line = fc
  .tuple(words, fc.constantFrom(null, null, null, "rtl", "ltr"))
  .map(([text, dir]) => ({
    type: "paragraph",
    ...(dir ? { attrs: { dir } } : {}),
    ...(text ? { content: [T(text)] } : {}),
  }));
const some = fc.array(line, { minLength: 1, maxLength: 3 });
const li = (...content: JSONObject[]): JSONObject => ({ type: "listItem", content });
const block: fc.Arbitrary<JSONObject> = fc.oneof(
  line,
  words.map((text) => build.h(2, ...(text ? [T(text)] : []))),
  some.map((lines) => ({ type: "bulletList", content: lines.map((l) => li(l)) })),
  fc.tuple(line, some).map(([first, rest]) => ({
    type: "orderedList",
    content: [li(first, { type: "bulletList", content: rest.map((l) => li(l)) })],
  })),
  some.map((lines) => build.node("blockquote", {}, ...lines)),
  some.map((lines) => build.node("callout", {}, ...lines)),
);
const document_ = fc.array(block, { minLength: 1, maxLength: 5 });

describe("EC-BID-17 a saved page reads as it did in the editor", () => {
  it("every line, list, quote and number of a static page reads the way the editor shows it", async () => {
    await fc.assert(
      fc.asyncProperty(document_, fc.constantFrom("ltr", "rtl"), async (blocks, dir) => {
        const { json } = engine.load(build.doc(...blocks));
        const live = await editorPage(json, dir);
        const drawn = page(engine.toHTML(json, { reading: readingFor(dir) }), dir);
        expect(seen(drawn)).toEqual(seen(live));
      }),
      { numRuns: 150 },
    );
  });

  it("without knowing the page around it, the same from the first letter on", () => {
    const { json } = engine.load(
      build.doc(build.p(T("12 ")), build.p(T("مرحبا")), build.p(T("+966 55 123 4567"))),
    );
    const html = engine.toHTML(json, { reading: readingFor() });
    for (const dir of ["ltr", "rtl"] as const)
      expect(seen(page(html, dir)).map((l) => l.split(" ")[1])).toEqual([dir, "rtl", "rtl"]);
  });

  it("a document with a direction of its own keeps it wherever it is shown", () => {
    const { json } = engine.load({
      type: "doc",
      attrs: { dir: "rtl" },
      content: [build.p(T("12"))],
    });
    expect(engine.toHTML(json, { reading: readingFor("ltr") })).toContain('data-auto-dir="rtl"');
  });

  it("nothing is lost or added when either HTML is read back", () => {
    fc.assert(
      fc.property(document_, fc.constantFrom("ltr", "rtl", null), (blocks, dir) => {
        const { json } = engine.load(build.doc(...blocks));
        const plain = engine.canonical(json);
        for (const html of [engine.toHTML(json), engine.toHTML(json, { reading: readingFor(dir) })])
          expect(engine.canonical(engine.load(html, "html").json)).toEqual(plain);
      }),
      { numRuns: 300 },
    );
  });

  it("getHTML seals the same parts off, in lines that read from the right by themselves, and says nothing else", () => {
    const html = (...blocks: JSONObject[]): string =>
      engine.toHTML(engine.load(build.doc(...blocks)).json).replaceAll(/ data-id="[^"]*"/g, "");
    expect(html(build.p(T("اتصل +966 55 123 4567 & -5")))).toBe(
      '<p>اتصل <bdi dir="ltr">+966 55 123 4567</bdi> &amp; <bdi dir="ltr">-5</bdi></p>',
    );
    const link = {
      type: "text",
      text: "a.co/",
      marks: [{ type: "link", attrs: { href: "https://a.co/" } }],
    };
    expect(html(build.p(T("انظر "), link))).toContain('><bdi dir="ltr">a.co/</bdi></a>');
    for (const text of ["Call +966 55 123 4567", "+966 55 123 4567", "من 10 - 20"])
      expect(html(build.p(T(text)))).toBe(`<p>${text}</p>`);
  });
});
