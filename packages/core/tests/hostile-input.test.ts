// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { renderTex } from "../src/features/math/tex.ts";
import {
  build,
  createContentEngine,
  createEditor,
  drawContent,
  isAllowedUrl,
  isPublicFetchUrl,
  type JSONObject,
  resolveEmbed,
  type SatrainEditor,
} from "../src/index.ts";
import { capHtmlDepth, cleanPastedHtml } from "../src/paste/clean/index.ts";
import { createPresenceTracker } from "../src/presence/tracker.ts";
import type { PresenceUser } from "../src/sync/types.ts";

const engine = createContentEngine({ preset: "document" });
const doc = (...content: unknown[]): JSONObject =>
  ({ type: "doc", content }) as unknown as JSONObject; // as-ok: hostile on purpose
const editors: SatrainEditor[] = [];
afterEach(() => {
  for (const e of editors.splice(0)) e.destroy();
  document.body.replaceChildren();
});

/** A page into which somebody else's change brings a block: no loader has seen its attributes. */
function receivedNode(json: object): HTMLElement {
  const editor = createEditor({
    preset: "document",
    features: { columns: true },
    content: build.doc(build.p(build.text("a"))),
  });
  editors.push(editor);
  const el = document.createElement("div");
  document.body.append(el);
  editor.mount(el);
  const { state, view } = editor.tiptap;
  view.dispatch(state.tr.insert(state.doc.content.size, state.schema.nodeFromJSON(json)));
  expect(editor.tiptap.state.doc.childCount).toBe(2);
  return view.dom;
}

const MARKS = ["link", "highlight", "textColor", "fontSize"];
function received(type: string, attrs: Record<string, unknown>): HTMLElement {
  if (MARKS.includes(type)) {
    const text = { type: "text", text: "words", marks: [{ type, attrs }] };
    return receivedNode({ type: "paragraph", content: [text] });
  }
  const node = { type, attrs };
  return receivedNode(type === "mention" ? { type: "paragraph", content: [node] } : node);
}

describe("EC-SEC-14 · what another person sends into an open page", () => {
  const url = "javascript:alert(document.domain)";
  it.each([
    ["mention", { href: url, label: "Ada", kind: "user", targetId: "1" }],
    ["bookmark", { url }],
    ["embed", { url }],
    ["file", { src: url, name: "a.pdf" }],
    ["link", { href: url }],
  ])("a %s has no link that runs code", (name, attrs) => {
    const page = received(name, attrs);
    expect([...page.querySelectorAll("a")].map((a) => a.getAttribute("href"))).not.toContain(url);
  });

  it("a picture that is selected gives its tools no such address either", () => {
    for (const [src, given] of [
      [url, null],
      ["https://example.com/a.png", "https://example.com/a.png"],
    ]) {
      received("image", { src });
      const editor = editors.at(-1);
      editor?.tiptap.commands.setNodeSelection(3);
      expect(editor?.selection.media()).toMatchObject({ kind: "image", src: given });
    }
  });

  const css = ";position:fixed;inset:0";
  it.each([
    ["paragraph", { textAlign: `left${css}` }],
    ["highlight", { color: `#fff${css}` }],
    ["textColor", { color: `#fff${css}` }],
    ["fontSize", { size: `1px${css};width:9px` }],
  ])("a %s brings no style of its own", (name, attrs) => {
    const page = received(name, attrs);
    for (const el of page.querySelectorAll<HTMLElement>("[style]"))
      expect(el.style.position, name).toBe("");
  });

  it("the width of a column and of a cell is a number", () => {
    const p = { type: "paragraph" };
    const column = { type: "column", attrs: { width: `1${css}` }, content: [p] };
    const cell = { type: "tableCell", attrs: { colwidth: [`1px${css}`] }, content: [p] };
    const columns = receivedNode({ type: "columns", content: [column, column] });
    const table = receivedNode({ type: "table", content: [{ type: "tableRow", content: [cell] }] });
    for (const el of [...columns.querySelectorAll("*"), ...table.querySelectorAll("*")])
      expect(el.getAttribute("style") ?? "").not.toContain("position");
    expect(table.querySelector("table")).not.toBeNull();
  });

  it("values that are right still show", () => {
    expect(received("paragraph", { textAlign: "center" }).innerHTML).toContain(
      "text-align: center",
    );
    expect(received("fontSize", { size: "18px" }).innerHTML).toContain("font-size: 18px");
    const page = received("mention", {
      href: "/people/1",
      label: "Ada",
      kind: "user",
      targetId: "1",
    });
    expect(page.querySelector("a")?.getAttribute("href")).toBe("/people/1");
  });

  it("a place that is none is nobody's caret, and stops nothing", () => {
    const page = engine.node(engine.load(doc({ type: "paragraph" })).json);
    const id = String(page.firstChild?.attrs["id"]);
    for (const selection of [
      "x",
      [],
      {},
      { start: null, end: null },
      { start: { blockId: id, offset: "1" }, end: { blockId: id } },
    ]) {
      const tracker = createPresenceTracker();
      const user = { id: "1", name: "A", color: "#fff", selection } as unknown as PresenceUser; // as-ok: hostile
      tracker.update([user], page);
      expect(tracker.places.size).toBe(0);
    }
  });
});

describe("EC-SEC-15 · small input that costs much", () => {
  it("references that stand for references are no address, however many", () => {
    for (const n of [10, 200_000]) expect(isAllowedUrl(`&#38;${"#38;".repeat(n)}`)).toBe(false);
    expect(isAllowedUrl("https://a.b/?x=1&amp;y=2&#38;z=3")).toBe(true);
  });

  it.each([1000, 50_000])("%i unknown nodes inside of each other load", (depth) => {
    const text = `${'{"type":"x","content":['.repeat(depth)}{"type":"paragraph"}${"]}".repeat(depth)}`;
    for (const version of [0, 1]) {
      const got = engine.load(
        `{"type":"doc","attrs":{"schemaVersion":${version}},"content":[${text}]}`,
      );
      expect(got.json["type"]).toBe("doc");
      expect(got.issues.some((i) => i.code === "max-depth")).toBe(true);
    }
  });

  it("a word in twenty unknown nodes is kept", () => {
    const words = { type: "paragraph", content: [{ type: "text", text: "kept" }] };
    let node: object = words;
    for (let i = 0; i < 20; i++) node = { type: "x", content: [node] };
    expect(engine.toText(engine.load(doc(node)).json)).toBe("kept");
  });

  it("a word takes a number of marks that can be read, and says what it left out", () => {
    const marks = Array.from({ length: 5000 }, (_, i) => ({
      type: "comment",
      attrs: { threadId: `thread-${i}` },
    }));
    const got = engine.load(
      doc({ type: "paragraph", content: [{ type: "text", text: "a", marks }] }),
    );
    expect(engine.node(got.json).firstChild?.firstChild?.marks.length).toBe(256);
    expect(got.issues.filter((i) => i.code === "max-marks")).toHaveLength(1);
  });

  it("pasted HTML with tags that never end is read once", () => {
    const html = "<a ".repeat(100_000);
    const start = performance.now();
    expect(capHtmlDepth(html, 96)).toBe(html);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it("a formula of many accents, or with the name of something every object has, is shown as its source", () => {
    const draw = (tex: string): boolean => renderTex(tex, true, document.createElement("div"));
    for (const tex of [
      "\\hat".repeat(5000),
      "\\constructor",
      "\\toString",
      "\\begin{constructor}a\\end{constructor}",
    ])
      expect(draw(tex), tex.slice(0, 20)).toBe(false);
    expect(draw(`${"\\frac{1}{1+".repeat(20)}x${"}".repeat(20)}`)).toBe(true);
  });

  it("such a formula does not keep the ones after it from being drawn", async () => {
    for (const latex of ["\\constructor", "x"]) {
      const el = document.body.appendChild(document.createElement("span"));
      el.className = "satrain-math";
      el.dataset["latex"] = latex;
    }
    await drawContent(document.body);
    expect(document.querySelectorAll("math")).toHaveLength(1);
  });
});

describe("EC-SEC-16 · addresses and HTML nobody writes by hand", () => {
  it("a map whose address is not well encoded is still a page", () => {
    const url = "https://www.google.com/maps/place/100%zz+R&D/@1,2";
    expect(resolveEmbed(url)?.src).toBe(
      "https://www.google.com/maps?q=100%25zz%20R%26D&output=embed",
    );
    expect(engine.toHTML(doc({ type: "embed", attrs: { url } }))).toContain("google.com/maps?q=");
    expect(
      resolveEmbed("https://www.google.com/maps/place/%D8%AC%D8%AF%D8%A9+KSA/")?.src,
    ).toContain(encodeURIComponent("جدة KSA"));
  });

  it("a paste keeps the words of elements with attributes that have no proper name", () => {
    const { body } = cleanPastedHtml(
      '<div "x" @click="go()">one</div><center <b>two</center><figure class="callout" =y><p>three</p></figure>',
      document,
      { colors: "map", fonts: "map", maxElements: 1000, remoteImages: "keep" } as never,
    );
    expect(body.textContent).toContain("one");
    expect(body.textContent).toContain("three");
  });

  it("a server fetches no address that leads inside in IPv6 clothes", () => {
    for (const host of [
      "::7f00:1",
      "::127.0.0.1",
      "64:ff9b::a9fe:a9fe",
      "64:ff9b:1::1",
      "2002:7f00:1::",
      "2001:0:1::1",
      "ff02::1",
      "fec0::1",
      "100::1",
      "::ffff:0:7f00:1",
      "::ffff:10.0.0.1",
    ])
      expect(isPublicFetchUrl(`http://[${host}]/`), host).toBe(false);
    for (const host of ["2606:4700:4700::1111", "2001:4860:4860::8888", "::ffff:8.8.8.8"])
      expect(isPublicFetchUrl(`http://[${host}]/`), host).toBe(true);
  });

  it("two strokes of either kind are another host, not a page of this one", () => {
    for (const url of ["//evil.example", "/\\evil.example", "\\\\evil.example"])
      expect(isAllowedUrl(url), url).toBe(false);
    expect(isAllowedUrl("/a/b")).toBe(true);
  });
});
