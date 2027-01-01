import { build, createEditor, type JSONObject, writeZip } from "@satrain/core";
import { describe, expect, it } from "vitest";
import { csvToTable, fromXlsx, tableRows, tableToCsv, tableToXlsx } from "../src/index.ts";
import { readNumber, showNumber } from "../src/xlsx/format.ts";

const { p, text } = build;
const cell = (value: string, attrs: JSONObject = {}, type = "tableCell"): JSONObject => ({
  type,
  attrs,
  content: value === "" ? [{ type: "paragraph" }] : value.split("\n").map((v) => p(text(v))),
});
const table = (rows: JSONObject[][]): JSONObject => ({
  type: "table",
  content: rows.map((content) => ({ type: "tableRow", content })),
});
const tableOf = (json: JSONObject): JSONObject => {
  const found = (json["content"] as JSONObject[]).find((n) => n["type"] === "table");
  if (!found) throw new Error("no table");
  return found;
};
const cellsOf = (t: JSONObject): JSONObject[][] =>
  (t["content"] as JSONObject[]).map((r) => r["content"] as JSONObject[]);
const attrsOf = (c: JSONObject | undefined): unknown => c?.["attrs"] ?? {};

const enc = new TextEncoder();
/** A workbook with one sheet, its styles and its links. */
const book = (sheet: string, more: { styles?: string; rels?: string } = {}): Uint8Array =>
  writeZip(
    [
      [
        "xl/workbook.xml",
        '<workbook xmlns:r="r"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>',
      ],
      [
        "xl/_rels/workbook.xml.rels",
        '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      ],
      ["xl/worksheets/sheet1.xml", `<worksheet xmlns:r="r">${sheet}</worksheet>`],
      ...(more.styles ? [["xl/styles.xml", `<styleSheet>${more.styles}</styleSheet>`]] : []),
      ...(more.rels
        ? [["xl/worksheets/_rels/sheet1.xml.rels", `<Relationships>${more.rels}</Relationships>`]]
        : []),
    ].map(([path = "", data = ""]) => ({ path, data: enc.encode(data) })),
  );

describe("EC-XLS-04 · numbers are read as the sheet shows them", () => {
  it.each([
    ["0.15", "0%", "15%"],
    ["0.1525", "0.0%", "15.3%"],
    ["1234.5", "#,##0.00", "1,234.50"],
    ["1234567", "#,##0", "1,234,567"],
    ["-1200", "#,##0;(#,##0)", "(1,200)"],
    ["-1200", "#,##0", "-1,200"],
    ["1.005", "0.00", "1.01"],
    ["2.5", "0.##", "2.5"],
    ["3", "0.##", "3"],
    ["7", "000", "007"],
    ["1200", "[$SAR] #,##0.00", "SAR 1,200.00"],
    ["1200", '_-* #,##0.00\\ "ر.س"_-', "1,200.00 ر.س"],
    ["1500000", '0.0,,"M"', "1.5M"],
    ["0.30000000000000004", "General", "0.3"],
    ["-0.001", "0.00", "0.00"],
    ["0.5", "# ?/?", "0.5"],
    ["12", '[>10]"many";0', "12"],
    ["501234567", "000 000 0000", "501234567"],
  ])("%s as %s is %s", (raw, code, shown) => {
    expect(showNumber(raw, code)).toBe(shown);
  });
});

describe("EC-XLS-05 · a text becomes a number only when the sheet shows it the same", () => {
  it("keeps codes, phone numbers and long numbers as text", () => {
    for (const t of ["007", "0501234567", "+966501234567", "1234567890123456", "1,2", "-0", "1e5"])
      expect(readNumber(t), t).toBeNull();
    expect(readNumber("1,200.50")).toEqual({ value: "1200.5", code: "#,##0.00" });
    expect(readNumber("15%")).toEqual({ value: "0.15", code: "0%" });
    expect(readNumber("2.5")).toEqual({ value: "2.5", code: "" });
  });

  it("every text is there again after a round trip", async () => {
    const values = [
      "007",
      "0501234567",
      "1,200.50",
      "1.50",
      "15%",
      "-3",
      "2026-12-25",
      "2024",
      "مرحبا",
    ];
    const out = await fromXlsx(
      tableToXlsx(table([[cell("v", {}, "tableHeader")], ...values.map((v) => [cell(v)])])),
    );
    expect(tableRows(tableOf(out.json)).flat()).toEqual(["v", ...values]);
  });
});

describe("EC-XLS-06 · merged cells, links and the shape of a sheet", () => {
  const merged = table([
    [cell("a", { colspan: 2 }), cell("b")],
    [cell("c", { rowspan: 2 }), cell("d"), cell("e")],
    [cell("f"), cell("g")],
  ]);

  it("cells beside and under a merged one stay in their columns, in CSV too", () => {
    expect(tableRows(merged)).toEqual([
      ["a", "", "b"],
      ["c", "d", "e"],
      ["", "f", "g"],
    ]);
    expect(tableToCsv(merged)).toBe("a,,b\r\nc,d,e\r\n,f,g\r\n");
  });

  it("merged cells go to Excel and come back", async () => {
    const out = await fromXlsx(tableToXlsx(merged), { header: false });
    const rows = cellsOf(tableOf(out.json));
    expect(rows.map((r) => r.length)).toEqual([2, 3, 2]);
    expect(attrsOf(rows[0]?.[0])).toMatchObject({ colspan: 2 });
    expect(attrsOf(rows[1]?.[0])).toMatchObject({ rowspan: 2 });
    expect(out.report.losses.map((l) => l.type)).toEqual(["cellFormatting"]);
    const e = createEditor({ preset: "blocks", content: out.json });
    expect(e.getText()).toContain("g");
    e.destroy();
  });

  it("a link stays a link, both ways; an unsafe one does not come in", async () => {
    const linked: JSONObject = {
      type: "tableCell",
      content: [
        p({
          type: "text",
          text: "Site",
          marks: [{ type: "link", attrs: { href: "https://example.com/?a=1&b=2" } }],
        }),
      ],
    };
    const back = await fromXlsx(tableToXlsx(table([[linked]])), { header: false });
    expect(JSON.stringify(back.json)).toContain('"href":"https://example.com/?a=1&b=2"');
    const bad = await fromXlsx(
      book(
        '<sheetData><row r="1"><c r="A1" t="str"><v>x</v></c></row></sheetData><hyperlinks><hyperlink ref="A1" r:id="rId1"/></hyperlinks>',
        {
          rels: '<Relationship Id="rId1" Type="t/hyperlink" Target="javascript:alert(1)" TargetMode="External"/>',
        },
      ),
    );
    expect(JSON.stringify(bad.json)).not.toContain("javascript");
  });

  it("empty cells with a style do not make the table larger; notes and drawings are told", async () => {
    const blank = Array.from(
      { length: 60 },
      (_, i) => `<c r="${i > 25 ? "B" : ""}${String.fromCharCode(65 + (i % 26))}9" s="1"/>`,
    );
    const out = await fromXlsx(
      book(
        `<sheetViews><sheetView rightToLeft="1"/></sheetViews><sheetData><row r="1"><c r="A1" t="str"><v>a</v></c><c r="B1"><v>1</v></c></row><row r="9">${blank.join("")}</row></sheetData><drawing r:id="rId9"/>`,
        { rels: '<Relationship Id="rId8" Type="t/comments" Target="../comments1.xml"/>' },
      ),
      { header: false },
    );
    expect(out.sheets[0]?.rows).toEqual([["a", "1"]]);
    expect(attrsOf(tableOf(out.json))).toEqual({ dir: "rtl" });
    // Numbers line up at the end of the line, which is on the left here.
    expect(attrsOf(cellsOf(tableOf(out.json))[0]?.[1])).toEqual({ align: "left" });
    expect(out.report.losses.map((l) => l.type)).toEqual(["comment", "drawing", "cellFormatting"]);
  });
});

describe("EC-DCX-07 · CSV of what is in a cell", () => {
  it("the items of a list are lines, a done task says so, a picture gives its text", () => {
    const item = (value: string, attrs: JSONObject = {}, type = "listItem"): JSONObject => ({
      type,
      attrs,
      content: [p(text(value))],
    });
    const rows = tableRows(
      table([
        [
          {
            type: "tableCell",
            content: [{ type: "bulletList", content: [item("one"), item("two")] }],
          },
          {
            type: "tableCell",
            content: [
              {
                type: "taskList",
                content: [
                  item("done", { checked: true }, "taskItem"),
                  item("open", { checked: false }, "taskItem"),
                ],
              },
            ],
          },
          {
            type: "tableCell",
            content: [{ type: "image", attrs: { src: "https://x.test/a.png", alt: "A lake" } }],
          },
        ],
      ]),
    );
    expect(rows).toEqual([["• one\n• two", "☑ done\n☐ open", "A lake"]]);
  });

  it("columns of numbers line up at their end; lines of a cell are paragraphs", () => {
    const t = csvToTable('Item,Price\nTea,"1,200"\n"two\nlines",15%');
    const rows = cellsOf(t);
    expect(rows.map((r) => attrsOf(r[1]))).toEqual([
      { align: "right" },
      { align: "right" },
      { align: "right" },
    ]);
    expect(rows[2]?.[0]?.["content"]).toHaveLength(2);
  });

  it("what the guard put before a formula is taken off again, amounts are left alone", () => {
    const rows = [["=1+1"], ["-5%"], ["-1,200.50"], ["+a"], ["'quoted"]];
    const csv = tableToCsv(table(rows.map((r) => r.map((v) => cell(v)))));
    expect(csv).toBe("'=1+1\r\n-5%\r\n\"-1,200.50\"\r\n'+a\r\n'quoted\r\n");
    expect(tableRows(csvToTable(csv))).toEqual(rows);
  });

  it("what does not fit is told, the separator line of Excel is read, an old Arabic file too", () => {
    const lost: unknown[] = [];
    csvToTable("a,b,c\n1,2,3\n4,5,6", { maxRows: 2, maxCols: 2, onLoss: (l) => lost.push(...l) });
    expect(lost).toEqual([
      { kind: "node", type: "tableRow", attrs: ["*"], count: 1 },
      { kind: "node", type: "tableCell", attrs: ["*"], count: 2 },
    ]);
    expect(tableRows(csvToTable("sep=;\r\na;b"))).toEqual([["a", "b"]]);
    // "مرحبا,1" in Windows-1256
    const old = new Uint8Array([0xe3, 0xd1, 0xcd, 0xc8, 0xc7, 0x2c, 0x31]);
    expect(tableRows(csvToTable(old))).toEqual([["مرحبا", "1"]]);
    expect(tableToCsv(table([[cell("مرحبا")]]), { bom: true }).startsWith("\ufeff")).toBe(true);
  });
});
