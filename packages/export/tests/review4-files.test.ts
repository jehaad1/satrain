import type { JSONObject } from "@satrain/core";
import { describe, expect, it } from "vitest";
import { csvToTable, fromXlsx, tableRows, tableToCsv } from "../src/index.ts";
import { deflateZip, utf8 } from "./helpers.ts";

const row = (words: string): JSONObject => ({
  type: "tableRow",
  content: [
    {
      type: "tableCell",
      content: [{ type: "paragraph", content: [{ type: "text", text: words }] }],
    },
  ],
});

describe("a CSV file that is read again", () => {
  it.each(["=1", "@ada", "＝1", "＋966 50", "－5", "＠ada"])("gives back %s as it was", (words) => {
    const table = { type: "table", content: [row("head"), row(words)] };
    expect(tableRows(csvToTable(tableToCsv(table)))).toEqual([["head"], [words]]);
  });
});

describe("a cell with more words than Excel writes, from another program", () => {
  it("is kept whole, or the sheet says that something is missing", async () => {
    const words = `${"a".repeat(32_766)}😀${"b".repeat(8000)} the end`;
    const parts = {
      "xl/workbook.xml":
        '<workbook><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>',
      "xl/_rels/workbook.xml.rels":
        '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      "xl/worksheets/sheet1.xml": `<worksheet><sheetData><row r="1"><c r="A1" t="str"><v>${words}</v></c></row></sheetData></worksheet>`,
    };
    const { sheets } = await fromXlsx(
      await deflateZip(Object.entries(parts).map(([path, text]) => ({ path, data: utf8(text) }))),
    );
    const cell = sheets[0]?.rows[0]?.[0] ?? "";
    expect(cell.isWellFormed()).toBe(true); // no half of a sign at the end
    expect(cell === words || sheets[0]?.truncated).toBe(true);
  });
});

describe("small files that would grow in the memory", () => {
  const book = (sheets: readonly string[]): Promise<Uint8Array> =>
    deflateZip(
      [
        [
          "xl/workbook.xml",
          `<workbook><sheets>${sheets.map((_, i) => `<sheet name="S${i}" sheetId="${i}" r:id="r${i}"/>`).join("")}</sheets></workbook>`,
        ],
        [
          "xl/_rels/workbook.xml.rels",
          `<Relationships>${sheets.map((_, i) => `<Relationship Id="r${i}" Target="worksheets/s${i}.xml"/>`).join("")}</Relationships>`,
        ],
        ...sheets.map((data, i) => [
          `xl/worksheets/s${i}.xml`,
          `<worksheet><sheetData>${data}</sheetData></worksheet>`,
        ]),
      ].map(([path = "", text = ""]) => ({ path, data: utf8(text) })),
    );
  const at = (ref: string, row: number): string =>
    `<row r="${row}"><c r="${ref}${row}" t="str"><v>x</v></c></row>`;

  it("a word far down in every sheet: the first one is whole, the rest say that they are cut", async () => {
    const { sheets } = await fromXlsx(await book([at("CV", 5000), at("CV", 5000), at("CV", 5000)]));
    expect(sheets.map((s) => s.truncated)).toEqual([false, true, true]);
    expect(sheets[0]?.rows[4999]?.[99]).toBe("x");
    expect(sheets.reduce((n, s) => n + s.rows.length * (s.rows[0]?.length ?? 0), 0)).toBeLessThan(
      501_000,
    );
  });

  it("many sheets of the usual size are whole", async () => {
    const { sheets } = await fromXlsx(await book(Array.from({ length: 10 }, () => at("Z", 1000))));
    expect(sheets.every((s) => !s.truncated && s.rows.length === 1000)).toBe(true);
  });
});
