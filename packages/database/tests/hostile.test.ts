import { describe, expect, it } from "vitest";
import { cellsFromStrings, inferFields } from "../src/csv.ts";
import {
  computeFormulas,
  exportCsv,
  type Field,
  parseCsv,
  type Row,
  validateFormula,
} from "../src/index.ts";
import { readCell } from "../src/read-cell.ts";
import { readStored } from "../src/stored.ts";

const ctx = { locale: "en", now: 0 };
const A: Field = { id: "a", name: "A", type: "text" };
const rowOf = (a: string): Row => ({
  id: "r",
  order: 1,
  values: { a },
  createdAt: 0,
  updatedAt: 0,
});
const formula = (id: string, expression: string, resultType: "text" | "date" = "text"): Field => ({
  id,
  name: id,
  type: "formula",
  expression,
  resultType,
});
/** What the last of the formulas gives on a row with a long text. */
const calc = (...fields: Field[]): unknown =>
  computeFormulas([rowOf("x".repeat(50_000))], [A, ...fields], ctx).get("r")?.[
    fields.at(-1)?.id ?? ""
  ];
const within = (ms: number, work: () => void): void => {
  const start = performance.now();
  work();
  expect(performance.now() - start).toBeLessThan(ms);
};

describe("EC-SEC-18 databases somebody else filled", () => {
  it.each(["constructor()", "toString()", "hasOwnProperty(1)"])(
    "%s is no function of the language",
    (expression) => {
      expect(calc(formula("f", expression))).toMatchObject({ error: "#NAME" });
      expect(validateFormula(expression, [])?.code).toBe("function");
    },
  );

  it.each([
    'dateAdd(now(), 1e300, "days")',
    'dateAdd(now(), 1e300, "months")',
    'format(dateAdd(now(), 9e9, "days"))',
    "now() + 1e300",
  ])("%s: a date no calendar has is an error in its cell", (expression) => {
    expect(calc(formula("f", expression))).toMatchObject({ error: "#NUM" });
    expect(calc(formula("f", expression, "date"))).toMatchObject({ error: "#NUM" });
  });

  it("a text that would fill the memory is refused before it is made", () => {
    const all = Array(60).fill('prop("A")').join(",");
    expect(calc(formula("f", `concat(${all})`))).toMatchObject({ error: "#LIMIT" });
    expect(calc(formula("f", 'replace(prop("A"), "x", prop("A"))'))).toMatchObject({
      error: "#LIMIT",
    });
    expect(calc(formula("f", 'concat(prop("A"), "!")'))).toHaveLength(50_001);
    expect(calc(formula("f", 'replace("a-b-c", "-", "+")'))).toBe("a+b+c");
    expect(calc(formula("f", 'join("a", "x")'))).toBe("a");
  });

  it("a formula without an expression stays out of sight like any field that is not understood", () => {
    const stored = readStored({
      schema: {
        name: "D",
        fields: [
          { id: "a", name: "A", type: "text" },
          { id: "f", name: "F", type: "formula" },
        ],
        views: [{ id: "v", name: "V", type: "table", visibleFields: [] }],
      },
      rows: [],
    } as never); // as-ok: hostile on purpose
    expect(stored?.schema.fields.map((f) => f.id)).toEqual(["a"]);
  });

  it("CSV: what a spreadsheet of another country takes for a new cell or a formula is written as text", () => {
    const out = (text: string): string =>
      exportCsv([A], [rowOf(text)], ctx, { bom: false }).split("\r\n")[1] ?? "";
    expect(out("x;=1+1")).toBe('"x;=1+1"');
    expect(out("x\t=1+1")).toBe('"x\t=1+1"');
    expect(out("\uFF1D1+1")).toBe("'\uFF1D1+1");
    for (const text of ["x;=1+1", "\uFF1D1+1", "=1", "a,b", 'a "b"']) {
      const line = parseCsv(exportCsv([A], [rowOf(text)], ctx)).rows[1] ?? [];
      expect(cellsFromStrings([A], line, ctx)).toEqual({ a: text });
    }
  });

  it("CSV: long cells and many rows are read in one pass", () => {
    const gap = " ".repeat(100_000);
    const date: Field = { id: "d", name: "D", type: "date" };
    const files: Field = { id: "f", name: "F", type: "files" };
    const people: Field = { id: "p", name: "P", type: "person" };
    const tags: Field = { id: "t", name: "T", type: "multiSelect", options: [] };
    within(3000, () => {
      expect(inferFields([["h"], [`1${gap}x`]], () => "i")[0]?.type).toBe("text");
      expect(readCell(date, `1${gap}x`, ctx)).toBeNull();
      expect(readCell(files, "a (".repeat(30_000), ctx)).toBeNull();
      expect(readCell(people, `a${gap};${gap}b`, ctx)).toEqual(["a", "b"]);
      expect(readCell(tags, `a${gap}b`, ctx)).toBeNull();
      const percent = Array.from({ length: 130_000 }, () => ["5.25%"]);
      expect(inferFields([["h"], ...percent], () => "i")[0]).toMatchObject({ precision: 2 });
    });
    expect(readCell(files, "a (b).png (https://x.co/a), c (https://x.co/(c))", ctx)).toEqual([
      { name: "a (b).png", url: "https://x.co/a" },
      { name: "c", url: "https://x.co/(c)" },
    ]);
  });
});
