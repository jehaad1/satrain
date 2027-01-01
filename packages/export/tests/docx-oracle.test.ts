import { createContentEngine, type JSONObject } from "@satrain/core";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { arbitraryDoc } from "../../testing/src/index.ts";
import { fromDocx, toDocx } from "../src/index.ts";

const RUNS = Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 60);
const engine = createContentEngine({ preset: "blocks" });

interface Node {
  readonly text?: string;
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly content?: readonly Node[];
}
const words = (n: Node): string => n.text ?? (n.content ?? []).map(words).join("");

/**
 * The document without ids and without a direction that says what its letters say already: Word has no paragraph that
 * finds its own direction, so the importer writes down the one it was given.
 */
function shape(n: Node): unknown {
  const attrs = { ...n.attrs };
  delete attrs["id"];
  const letter = /\p{L}/u.exec(words(n))?.[0];
  const own = letter && /[\u0590-\u08ff]/.test(letter) ? "rtl" : "ltr";
  if (!letter || attrs["dir"] === own) delete attrs["dir"];
  return { ...n, attrs, ...(n.content ? { content: n.content.map(shape) } : {}) };
}
const read = (json: JSONObject): Node => engine.canonical(engine.load(json).json) as Node; // as-ok: JSON of a document

/** Everything in everything, which `arbitraryDoc` does not make: lists, quotes, code and headings in lists and quotes. */
function nested(): fc.Arbitrary<JSONObject> {
  const make = (type: string, attrs: JSONObject, content: JSONObject[]): JSONObject => ({
    type,
    attrs,
    content,
  });
  const text = fc
    .constantFrom("alpha", "beta", "", "\u0645\u0631\u062d\u0628\u0627")
    .map((words): JSONObject[] => (words ? [{ type: "text", text: words }] : []));
  const indent = fc
    .constantFrom(0, 0, 1, 2)
    .map((steps): JSONObject => (steps > 0 ? { indent: steps } : {}));
  const line = fc.tuple(text, indent).map(([c, a]) => make("paragraph", a, c));
  const leaf = fc.oneof(
    { weight: 4, arbitrary: line },
    fc.tuple(text, indent).map(([c, a]) => make("heading", { level: 2, ...a }, c)),
    text.map((c) => make("codeBlock", { language: null }, c)),
    fc.constant(0).map((): JSONObject => ({ type: "divider" })),
  );
  const list = (inner: fc.Arbitrary<JSONObject>): fc.Arbitrary<JSONObject> =>
    fc
      .tuple(
        fc.constantFrom("bulletList", "orderedList", "taskList"),
        fc.array(fc.tuple(line, fc.array(inner, { maxLength: 3 })), { minLength: 1, maxLength: 2 }),
      )
      .map(([type, items]) => {
        const item = type === "taskList" ? "taskItem" : "listItem";
        return make(
          type,
          {},
          items.map(([head, rest]) => make(item, {}, [head, ...rest])),
        );
      });
  const quote = (inner: fc.Arbitrary<JSONObject>): fc.Arbitrary<JSONObject> =>
    fc.array(inner, { minLength: 1, maxLength: 3 }).map((c) => make("blockquote", {}, c));
  const plainList = list(line);
  const plainQuote = quote(fc.oneof(line, plainList));
  const fullList = list(fc.oneof({ weight: 2, arbitrary: leaf }, plainList, plainQuote));
  const cell = fc
    .array(fc.oneof(line, plainList, plainQuote), { minLength: 1, maxLength: 3 })
    .map((c) => make("tableCell", {}, c));
  const block = fc.oneof(
    { weight: 3, arbitrary: leaf },
    ...[plainList, plainQuote, fullList, quote(fc.oneof(line, fullList))],
    fc.tuple(cell, cell).map((c) => make("table", {}, [make("tableRow", {}, c)])),
    fc.constant(0).map((): JSONObject => ({ type: "toc" })),
  );
  return fc
    .array(block, { minLength: 1, maxLength: 5 })
    .map((content): JSONObject => ({ type: "doc", content }));
}

describe("EC-LSS-02 · a Word file says exactly what it loses", () => {
  const thereAndBack = async (doc: JSONObject): Promise<void> => {
    const before = read(doc);
    const file = toDocx(before as JSONObject); // as-ok: JSON of a document
    const { json, report } = await fromDocx(file.bytes);
    const after = read(json);
    const math = file.report.losses.some((l) => l.type.startsWith("math")); // comes back as text
    if (!math) expect(words(after)).toBe(words(before));
    const told = file.report.losses.length + report.losses.length > 0;
    if (!told) expect(shape(after)).toEqual(shape(before));
  };

  it("property: whatever changes on the way there and back is in a report, and no words are lost", async () => {
    await fc.assert(fc.asyncProperty(arbitraryDoc({ ids: true }), thereAndBack), {
      numRuns: RUNS,
    });
  });

  it("property: the same for lists, quotes, code and tables inside of each other", async () => {
    await fc.assert(fc.asyncProperty(nested(), thereAndBack), { numRuns: RUNS });
  });
});
