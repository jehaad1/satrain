// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  createContentEngine,
  exportHtmlLossless,
  importHtmlLossless,
  type JSONObject,
  readZip,
  SatrainError,
  type SearchQuery,
  writeZip,
} from "../src/index.ts";
import { createSearchEngine } from "../src/search/engine.ts";
import { isActiveSvg, safeMime } from "../src/uploads/sniff.ts";

const engine = createContentEngine({ preset: "document" });
/** Far above what the work takes and far below what it took. */
const within = (ms: number, work: () => void): void => {
  const start = performance.now();
  work();
  expect(performance.now() - start).toBeLessThan(ms);
};

describe("EC-SEC-17 files somebody else made", () => {
  it("lossless HTML: the language and the direction of the JSON never end the tag", () => {
    const attrs = { lang: '"><script>alert(1)</script>', dir: '" onclick="alert(1)' };
    const html = exportHtmlLossless({ type: "doc", attrs }, "<p>a</p>");
    const page = new DOMParser().parseFromString(html, "text/html");
    expect(page.querySelectorAll("script")).toHaveLength(1); // the payload, which is data
    expect(page.querySelector("article")?.getAttributeNames()).toEqual([
      "data-satrain-doc",
      "data-satrain-hash",
    ]);
    const kept = exportHtmlLossless({ type: "doc", attrs: { lang: "ar-SA", dir: "rtl" } }, "");
    expect(kept).toContain(' dir="rtl" lang="ar-SA">');
  });

  it("lossless HTML: thousands of payloads that never end are read in one pass", () => {
    const start = '<article data-satrain-doc="1" data-satrain-hash="a">';
    const many = '<script type="application/satrain+json">'.repeat(40_000);
    within(2000, () => expect(importHtmlLossless(`${start}${many}</script>`).exact).toBe(false));
    const json: JSONObject = { type: "doc", attrs: { lang: "ar" } };
    const quoted = '<p>&lt;script type="application/satrain+json"&gt;</p>';
    expect(importHtmlLossless(exportHtmlLossless(json, quoted)).json).toEqual(json);
  });

  it("a ZIP whose entries share their bytes does not become gigabytes", () => {
    const zip = writeZip([{ path: "a", data: new Uint8Array(1000) }]);
    const at = new DataView(zip.buffer).getUint32(zip.length - 6, true);
    const entry = zip.slice(at, zip.length - 22);
    const count = 100;
    const bomb = new Uint8Array(at + entry.length * count + 22);
    bomb.set(zip.slice(0, at));
    for (let i = 0; i < count; i++) bomb.set(entry, at + i * entry.length);
    bomb.set(zip.slice(zip.length - 22), bomb.length - 22);
    new DataView(bomb.buffer).setUint16(bomb.length - 12, count, true);
    expect(() => readZip(bomb)).toThrow(SatrainError);
    expect(readZip(zip)[0]?.data).toHaveLength(1000);
  });

  it.each([
    ["a prefix", '<svg xmlns:s="http://www.w3.org/2000/svg"><s:script>alert(1)</s:script></svg>'],
    ["a reference", '<svg><a href="java&#115;cript:alert(1)">x</a></svg>'],
    ["a line break", '<svg><a href="java&#10;script:alert(1)">x</a></svg>'],
    ["a style sheet", '<?xml version="1.0"?><?xml-stylesheet type="text/xsl" href="#a"?><svg/>'],
  ])("an SVG that hides its script behind %s is refused", (_, svg) => {
    expect(isActiveSvg(svg)).toBe(true);
  });

  it("an ordinary SVG is taken", () => {
    const svg =
      '<?xml version="1.0"?>\n<!-- made by hand -->\n<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">\n<title>A &#38; B</title><style>.a{fill:red}</style><a xlink:href="https://example.com"><path class="a" d="M0 0h1"/></a></svg>';
    expect(isActiveSvg(svg)).toBe(false);
  });

  it("every type a browser opens as a page is stored as bytes", () => {
    for (const type of ["application/atom+xml", "text/ecmascript", "Text/HTML; charset=utf-8"])
      expect(safeMime(type), type).toBe("application/octet-stream");
    for (const type of [
      "text/plain",
      "application/postscript",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ])
      expect(safeMime(type), type).toBe(type);
  });

  it("thousands of quotes inside of each other are refused with a typed error", () => {
    expect(() => engine.load("> ".repeat(8000), "markdown")).toThrow(SatrainError);
  });

  it("stars in a search do not try each other's places for ever", () => {
    const paragraph = (text: string) =>
      engine.node({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text }] }],
      });
    const search = (text: string, term: string) => {
      const query: SearchQuery = { term, mode: "wildcard" };
      return createSearchEngine()
        .search(paragraph(text), query)
        .matches.map((m) => m.text);
    };
    within(2000, () => expect(search("a".repeat(400), "a*a*a*a*a*b")).toEqual([]));
    expect(search("xx one two one three", "one*t?r")).toEqual(["one two one thr"]);
    expect(search("a1b2c a3c", "a*c")).toEqual(["a1b2c", "a3c"]);
    expect(search("a+b a.b", "a.*b")).toEqual(["a.b"]);
    expect(search("colour", "colo**r")).toEqual(["colour"]);
  });
});
