import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { builtinFeatureList } from "../src/features/index.ts";
import { createEditor, readingFor } from "../src/index.ts";
import type { JSONObject, JSONValue } from "../src/internal/json.ts";
import { createPipeline } from "../src/io/content-engine.ts";
import type { NodeType, ProseNode } from "../src/kernel/index.ts";
import { isClean } from "../src/schema/renderable.ts";
import { htmlByCopies } from "./support/html-by-copies.ts";

const RUNS = Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 200);
const options = {
  preset: "blocks",
  features: { database: true, noteLink: true, tag: true, due: true, island: true, comment: true },
} as const;
const pipeline = createPipeline({ ...options, catalogue: builtinFeatureList });
const { schema, sanitizers, limits } = pipeline.engine.compiled;
/** Does this page go the short way? */
const isShort = (doc: ProseNode): boolean => isClean(doc, { schema, sanitizers, limits }, true);

/** What an attribute of this name may hold: what is right, and what was never checked. */
const GOOD: Readonly<Record<string, readonly JSONValue[]>> = {
  dir: ["ltr", "rtl", "auto"],
  textAlign: ["start", "center", "end", "justify"],
  textColor: ["red", "blue", "#ff0000"],
  backgroundColor: ["yellow", "green"],
  color: ["yellow", "red"],
  indent: [0, 1, 3],
  lineHeight: [1.5, 2],
  lang: ["ar", "en-US"],
  level: [1, 2, 6],
  checked: [true, false],
  open: [true, false],
  locked: [true, false],
  latex: ["x^2", "a<b & c"],
  href: ["https://example.com/a?b=1&c=2", "/p", "mailto:a@example.com", "tel:+966551234567"],
  src: ["https://example.com/a.png", "data:image/png;base64,AAAA"],
  url: ["https://example.com/", "https://www.youtube.com/watch?v=dQw4w9WgXcQ"],
  title: ["A <b>title</b>", 'say "hi"', ""],
  colspan: [1, 2],
  colwidth: [[120], null],
  width: [50, 320, 0.5],
  doc: [{ type: "doc", content: [{ type: "paragraph" }] }],
  data: [{ rows: [{ src: "https://example.com/x.png" }] }],
  threadId: ["th_1", "th_2"],
  language: ["ts", null],
  start: [1, 5],
};
const BAD: readonly JSONValue[] = [
  "javascript:alert(1)",
  "blob:https://example.com/1",
  "<x onclick='1'>",
  -7,
  99,
  true,
  { src: "blob:https://example.com/2" },
  { marks: [{ type: "comment", attrs: { threadId: "t" } }] },
];
const TEXT: readonly string[] = [
  "words",
  " ",
  "a < b && c > d \"e\" 'f'",
  "مرحبا",
  "+966 55 123 4567",
  "اتصل 0551234567 الآن",
  "-5%",
  "2026-12-24",
  "https://example.com/a/",
  "👨‍👩‍👧",
  "1. ",
  "\t",
  "é",
];

/** Any document the schema allows, by a walk over its rules; one attribute in `wild` is something nobody checked. */
function anyDoc(rand: () => number, wild: number): JSONObject {
  const pick = <T>(all: readonly T[]): T => all[Math.floor(rand() * all.length)] as T;
  let ids = 0;
  const attrsOf = (spec: { attrs?: object | null | undefined }): JSONObject => {
    const out: JSONObject = {};
    for (const key of Object.keys(spec.attrs ?? {})) {
      if (key === "id") out[key] = `b${String(ids++).padStart(11, "0")}`;
      if (key in GOOD && rand() < 0.4) out[key] = pick(GOOD[key] ?? []);
      if (rand() < wild) out[key] = pick(BAD);
    }
    return out;
  };
  const marksFor = (parent: NodeType): JSONObject[] => {
    let set: ProseNode["marks"] = [];
    for (let i = Math.floor(rand() * 4); i > 0; i--) {
      const type = pick(Object.values(schema.marks));
      if (parent.allowsMarkType(type)) set = type.create(attrsOf(type.spec)).addToSet(set);
    }
    return set.map((m) => m.toJSON() as JSONObject);
  };
  const build = (type: NodeType, parent: NodeType | null, depth: number): JSONObject => {
    const marks = parent && type.isInline && rand() < 0.5 ? marksFor(parent) : [];
    const own = marks.length > 0 ? { marks } : {};
    if (type.isText) return { type: "text", text: pick(TEXT), ...own };
    const content: JSONObject[] = [];
    let match = type.contentMatch;
    for (let n = 0; n < 24; n++) {
      if (match.validEnd && (rand() < 0.3 || (depth > 4 && content.length > 0))) break;
      const edges = Array.from({ length: match.edgeCount }, (_, i) => match.edge(i));
      // Deep down only what ends soon.
      const near = depth > 3 ? edges.filter((e) => e.type.isTextblock || e.type.isInline) : edges;
      if (edges.length === 0) break;
      const edge = pick(near.length > 0 ? near : edges);
      content.push(build(edge.type, type, depth + 1));
      match = edge.next;
    }
    return { type: type.name, attrs: attrsOf(type.spec), content, ...own };
  };
  return build(schema.topNodeType, null, 0);
}

const seeds = fc.integer({ min: 1, max: 0x7fffffff });
const from = (seed: number) => {
  let state = seed;
  return () => {
    state = (Math.imul(state, 48271) >>> 0) % 0x7fffffff || 1;
    return state / 0x7fffffff;
  };
};

describe("EC-LSS-32 the HTML of a page is the same, byte by byte, as by the long way", () => {
  it("every kind of block and mark, checked or not", () => {
    const seen = new Set<string>();
    let short = 0;
    fc.assert(
      fc.property(seeds, fc.constantFrom(0, 0, 0.004, 0.05), (seed, wild) => {
        const raw = anyDoc(from(seed), wild);
        const doc = schema.nodeFromJSON(seed % 2 === 0 ? pipeline.engine.load(raw).json : raw);
        doc.descendants((node) => {
          seen.add(node.type.name);
          for (const mark of node.marks) seen.add(mark.type.name);
        });
        const json = doc.toJSON() as JSONObject;
        const long = htmlByCopies(pipeline.engine, json);
        expect(pipeline.docHTML(doc)).toBe(long);
        expect(pipeline.engine.toHTML(json)).toBe(long);
        const reading = readingFor("rtl");
        expect(pipeline.engine.toHTML(json, { reading })).toBe(
          htmlByCopies(pipeline.engine, json, reading),
        );
        if (isShort(doc) && long.length > 200) short++;
      }),
      { numRuns: RUNS },
    );
    expect(short).toBeGreaterThan(RUNS / 5);
    expect(short).toBeLessThan(RUNS);
    const all = [...Object.keys(schema.nodes), ...Object.keys(schema.marks)];
    if (RUNS >= 200) expect(all.filter((name) => name !== "doc" && !seen.has(name))).toEqual([]);
  }, 120_000);

  it("a page in an editor, whose schema is another object, with comments on it", () => {
    fc.assert(
      fc.property(seeds, (seed) => {
        const editor = createEditor({ ...options, content: anyDoc(from(seed), 0) });
        const json = editor.getJSON({ compact: false });
        expect(editor.getHTML()).toBe(htmlByCopies(pipeline.engine, json));
        expect(isShort(editor.tiptap.state.doc)).toBe(true);
        editor.destroy();
      }),
      { numRuns: Math.ceil(RUNS / 5) },
    );
  }, 120_000);

  it("a comment that ends inside a word with a number, or in the middle of a phone number", () => {
    const marks = [{ type: "comment", attrs: { threadId: "th_1" } }];
    for (const [one, two] of [
      ["مرحبا", "-5%"],
      ["اتصل +966 55", " 123 4567"],
    ]) {
      const content: JSONObject[] = [
        { type: "text", text: one ?? "", marks },
        { type: "text", text: two ?? "" },
      ];
      const page = {
        type: "doc",
        content: [{ type: "paragraph", attrs: { dir: "rtl" }, content }],
      };
      const editor = createEditor({ ...options, content: page });
      const json = editor.getJSON({ compact: false });
      expect(editor.getHTML()).toBe(pipeline.engine.toHTML(json));
      expect(editor.getHTML()).toBe(htmlByCopies(pipeline.engine, json));
      editor.destroy();
    }
  });

  it("deeper than the short way goes", () => {
    let node: JSONObject = { type: "paragraph", content: [{ type: "text", text: "deep" }] };
    for (let i = 0; i < 90; i++) node = { type: "blockquote", content: [node] };
    const doc = schema.nodeFromJSON({ type: "doc", content: [node] });
    expect(pipeline.docHTML(doc)).toBe(htmlByCopies(pipeline.engine, doc.toJSON() as JSONObject));
  });
});
