import { describe, expect, it } from "vitest";
import {
  cellsFromStrings,
  convertCell,
  exportCsv,
  type Field,
  inferFields,
  parseCsv,
  type Row,
} from "../src/index.ts";
import { decimalOf, readCell, readDate } from "../src/read-cell.ts";
import { cellText, dateText, inlineText } from "../src/values.ts";
import { packCells, unpackCells } from "../src/view/clipboard.ts";
import { parseNumberInput } from "../src/view/input.ts";
import {
  planCells,
  planPaste,
  rowsToTsv,
  withCopiedOptions,
  withNewOptions,
} from "../src/view/paste.ts";

const options = [
  { id: "a", label: "In progress", color: "blue" },
  { id: "b", label: "Done, really", color: "green" },
] as const;
const FIELDS: readonly Field[] = [
  { id: "t", name: "Name", type: "text" },
  { id: "n", name: "Count", type: "number" },
  { id: "c", name: "Price", type: "number", format: "currency", currency: "USD", precision: 2 },
  { id: "p", name: "Share", type: "number", format: "percent" },
  { id: "s", name: "Status", type: "select", options },
  { id: "d", name: "Day", type: "date" },
  { id: "r", name: "Range", type: "date", range: true },
  { id: "dt", name: "When", type: "date", includeTime: true },
  { id: "x", name: "Done", type: "checkbox" },
  { id: "st", name: "Stars", type: "rating" },
  { id: "tel", name: "Phone", type: "phone" },
  { id: "m", name: "Tags", type: "multiSelect", options },
  { id: "who", name: "People", type: "person" },
  { id: "f", name: "Files", type: "files" },
];
const VALUES: Row["values"] = {
  t: "=1,200 things",
  n: 1200,
  c: 1200,
  p: 0.55,
  s: "b",
  d: "2026-03-04",
  r: { start: "2026-03-04", end: "2026-03-09" },
  dt: "2026-03-04T13:30:00.000Z",
  x: true,
  st: 3,
  tel: "+966 50 123 4567",
  m: ["a", "b"],
  who: ["Omar", "Lina"],
  f: [{ name: "a (1).png", url: "https://e.com/a.png" }],
};
const row = (values: Row["values"], id = "1"): Row => ({
  id,
  values,
  order: 1,
  createdAt: 0,
  updatedAt: 0,
});
const ctx = (locale: string) => ({ locale, now: Date.UTC(2026, 2, 10) });
const number: Field = { id: "n", name: "N", type: "number" };

describe("EC-DBX-80 what a cell shows can be read back", () => {
  it.each(["en", "en-GB", "ar", "de", "fr"])("as text of a spreadsheet, in %s", (locale) => {
    const text = rowsToTsv(FIELDS, [row(VALUES)], ctx(locale));
    const got = planPaste(FIELDS, [row({}, "2")], parseCsv(text, "\t").rows, 0, 0, ctx(locale));
    // People, files and labels with a comma are apart only in our own cells and files.
    const { m: _m, who: _w, f: _f, ...told } = VALUES;
    expect(got.updates[0]?.patch).toMatchObject(told);
  });
  it("as a CSV file, with every value of every kind", () => {
    const simple = { ...VALUES, m: ["a"], f: [{ name: "a.png", url: "https://e.com/a.png" }] };
    const csv = exportCsv(FIELDS, [row(simple)], ctx("en"));
    const [, line = []] = parseCsv(csv).rows;
    expect(cellsFromStrings(FIELDS, line, ctx("en"))).toEqual(simple);
  });
  it("as cells copied in the editor: exact, and an empty cell empties its target", () => {
    const copied = unpackCells(packCells(FIELDS, [row(VALUES), row({})], ctx("en"), true));
    if (!copied) throw new Error("not read");
    const into = [row({}, "2"), row(VALUES, "3")];
    const plan = planCells(FIELDS, into, copied.fields, copied.rows, 0, 0, ctx("en"));
    expect(plan.updates[0]?.patch).toEqual(VALUES);
    expect(Object.values(plan.updates[1]?.patch ?? {}).every((v) => v === null)).toBe(true);
    expect(plan.unread).toBe(0);
  });
  it("what is not ours on the clipboard is not taken for cells, and no address runs a script", () => {
    expect(unpackCells("")).toBeNull();
    expect(unpackCells('{"v":2}')).toBeNull();
    expect(unpackCells('{"v":1,"fields":[1],"rows":[]}')).toBeNull();
    const bad = { v: 1, fields: [{ id: "f", type: "files" }], whole: false };
    const files = [[[{ name: "x", url: "javascript:alert(1)" }]], [{ any: "thing" }]];
    expect(unpackCells(JSON.stringify({ ...bad, rows: files }))?.rows).toEqual([[[]], [null]]);
  });
});

describe("EC-DBX-88 numbers in a right-to-left language", () => {
  const amount: Field = { id: "p", name: "p", type: "number", format: "currency", currency: "USD" };
  const riyal: Field = { ...amount, currency: "SAR" };
  const arabic = { locale: "ar", now: 0 };
  it("sign, currency and digits stand in one order for every amount; the minus of riyals is at the digits", () => {
    expect(cellText(amount, 1200, arabic)).toBe("US$\u00a01,200.00");
    expect(cellText(amount, -45.25, arabic)).toBe("-US$\u00a045.25");
    expect(cellText({ ...amount, format: "percent" }, -0.125, arabic)).toBe("-12.5%");
    expect(cellText(riyal, -45.25, arabic)).toBe("ر.س.\u200f\u200e\u00a0-45.25");
    expect(readCell(riyal, cellText(riyal, -45.25, arabic), arabic)).toBe(-45.25);
  });
  it("inside a sentence they are closed off from the words around them", () => {
    const tel: Field = { id: "t", name: "t", type: "phone" };
    expect(inlineText(tel, "+966 55", arabic)).toBe("\u2066+966 55\u2069");
    expect(inlineText(tel, "+966 55", { locale: "en", now: 0 })).toBe("+966 55");
    expect(inlineText({ id: "x", name: "x", type: "text" }, "نص", arabic)).toBe("نص");
  });
});

describe("EC-DBX-81 numbers and dates the way sheets write them", () => {
  it.each([
    ["1,200", 1200],
    ["1,5", 1.5],
    ["1.234,56", 1234.56],
    ["1,234.56", 1234.56],
    ["1.234.567", 1234567],
    ["$1,200.00", 1200],
    ["US$ 5", 5],
    ["SAR 12.50", 12.5],
    ["12,50 €", 12.5],
    ["55%", 0.55],
    ["7%", 0.07],
    ["٥٥٪", 0.55],
    ["(1,200)", -1200],
    ["−3", -3],
    ["1.2e3", 1200],
    ["\u200f1,200.00\u00a0US$\u200e", 1200],
  ])("%s", (text, want) => expect(parseNumberInput(text)).toBe(want));
  it("what is no number is not made into one", () => {
    for (const s of ["", "soon", "3D", "12 apples", "1/2", "-", "%", "$"])
      expect(parseNumberInput(s), s).toBeNull();
  });
  it("a column with decimal commas says what its 1,200 means", () => {
    expect(decimalOf(["1,200", "1,5"])).toBe(",");
    expect(decimalOf(["1,200", "3"])).toBeUndefined();
    expect(readCell(number, "1,200", ctx("en"), ",")).toBe(1.2);
    expect(readCell(number, "1.200", ctx("en"), ",")).toBe(1200);
  });
  it("EC-DBX-101 a range says what both ends share once, and is read back the same", () => {
    const when = (start: string, end: string) => ({
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
    });
    const plain = (s: string): string => s.replace(/[\u2009\u202f]/g, " ");
    const meeting = when("2026-03-11T13:00", "2026-03-11T15:00");
    expect(plain(dateText(meeting, "en", true))).toBe("Mar 11, 2026, 1:00 – 3:00 PM");
    expect(plain(dateText(meeting, "ar", true))).toBe("11 مارس 2026، 1:00–3:00 م");
    expect(plain(dateText({ start: "2026-03-11", end: "2026-03-14" }, "en", false))).toBe(
      "Mar 11 – 14, 2026",
    );
    for (const locale of ["en", "ar", "ar-SA", "de", "fr"]) {
      for (const range of [
        meeting,
        when("2026-03-11T11:30", "2026-03-11T13:00"),
        when("2026-03-11T00:15", "2026-03-11T12:30"),
        when("2026-03-11T23:00", "2026-03-12T01:00"),
      ]) {
        const text = dateText(range, locale, true);
        expect(readDate(text, ctx(locale)), `${locale}: ${text}`).toEqual(range);
      }
      for (const [start, end] of [
        ["2026-03-11", "2026-03-14"],
        ["2025-03-28", "2025-04-02"],
        ["2026-12-28", "2027-01-03"],
      ] as const) {
        const text = dateText({ start, end }, locale, false);
        expect(readDate(text, ctx(locale)), `${locale}: ${text}`).toEqual({ start, end });
      }
    }
    expect(readDate("Dec 28 - Jan 3, 2027", ctx("en"))).toEqual({
      start: "2026-12-28",
      end: "2027-01-03",
    });
  });

  it("a stored date is a date, never the text that was typed", () => {
    expect(readDate("Mar 4, 2026", ctx("en"))).toBe("2026-03-04");
    expect(readDate("Wednesday, March 4, 2026", ctx("en"))).toBe("2026-03-04");
    expect(readDate("2026-03-04 00:00:00", ctx("en"))).toBe("2026-03-04");
    expect(readDate("2026-03-04T10:00:00+03:00", ctx("en"))).toBe("2026-03-04T07:00:00.000Z");
    for (const s of ["Room 12", "2026-02-31", "5", "next week", "10 / 12"])
      expect(readDate(s, ctx("en")), s).toBeNull();
    const text: Field = { id: "t", name: "T", type: "text" };
    const date: Field = { id: "t", name: "T", type: "date" };
    expect(convertCell(text, date, "Mar 4, 2026", ctx("en"))).toBe("2026-03-04");
    expect(convertCell(text, date, "Room 12", ctx("en"))).toBeNull();
  });
});

describe("EC-DBX-82 nothing in a file or a paste is dropped without a word", () => {
  const column = (values: readonly string[]): Field | undefined =>
    inferFields([["C"], ...values.map((v) => [v])], () => "id")[0];
  it("a code that looks like a number stays the text it is", () => {
    for (const v of ["0501234567", "01234", "+966501234567", "4111111111111111", "555 1234"])
      expect(column([v, v])?.type, v).toBe("text");
  });
  it("money, percent, grouped numbers and times get the column they need", () => {
    expect(column(["$1,200.00", "$3.50"])).toMatchObject({ format: "currency", currency: "USD" });
    expect(column(["12.5%", "3%"])).toMatchObject({ format: "percent", precision: 1 });
    expect(column(["1,200", "15"])).toMatchObject({ type: "number" });
    expect(column(["2026-03-04 10:00"])).toMatchObject({ type: "date", includeTime: true });
    expect(column(["2026-03-04/2026-03-09"])).toMatchObject({ type: "date", range: true });
  });
  it("a new choice joins the list; one that is there is found whatever its case", () => {
    const status = FIELDS.find((f) => f.id === "s");
    const [grown] = withNewOptions([status], [["Blocked"], ["DONE, REALLY"], [""]], ctx("en"));
    expect(grown?.type === "select" && grown.options.map((o) => o.label)).toEqual([
      "In progress",
      "Done, really",
      "Blocked",
    ]);
    expect(withNewOptions([status], [["done, really"]], ctx("en"))).toEqual([]);
    expect(withNewOptions([status], [["x".repeat(81)]], ctx("en"))).toEqual([]);
  });
  it("a choice from another database brings its color", () => {
    const to: Field = { id: "z", name: "Z", type: "select", options: [] };
    const [grown] = withCopiedOptions(
      [to],
      { fields: [{ ...to, options }], rows: [["b"]] },
      ctx("en"),
    );
    expect(grown).toMatchObject({ options: [{ label: "Done, really", color: "green" }] });
  });
  it("what a field cannot hold is counted, and the cell keeps what it had", () => {
    const plan = planPaste([number], [row({ n: 4 })], [["soon"], ["7"]], 0, 0, ctx("en"));
    expect(plan).toEqual({ updates: [], creates: [{ n: 7 }], unread: 1 });
  });
});

describe("EC-DBX-93 a debt in riyals, copied as text", () => {
  it("keeps the one mark that holds the minus at the digits, and is read back", () => {
    const field: Field = {
      id: "sar",
      name: "SAR",
      type: "number",
      format: "currency",
      currency: "SAR",
    };
    const row = (n: number): Row => ({ id: `r${n}`, values: { sar: n }, order: "a" }) as Row; // as-ok: only the values matter
    expect(rowsToTsv([field], [row(-45.25), row(1200)], ctx("ar"))).toBe(
      "ر.س.\u00a0\u200e-45.25\nر.س.\u00a01,200.00",
    );
    expect(readCell(field, "ر.س.\u00a0\u200e-45.25", ctx("ar"))).toBe(-45.25);
    expect(readCell(field, "\u20c1\u00a0-45.25", ctx("ar")), "the new sign of the riyal").toBe(
      -45.25,
    );
  });
});
