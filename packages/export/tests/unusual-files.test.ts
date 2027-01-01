import type { JSONObject } from "@satrain/core";
import { describe, expect, it, vi } from "vitest";
import { loadPackage } from "../src/docx/read-model.ts";
import { fromDocx, fromXlsx, tableRows } from "../src/index.ts";
import { deflateZip, utf8 } from "./helpers.ts";

const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
type Parts = Readonly<Record<string, string>>;

const zip = (parts: Parts): Promise<Uint8Array> =>
  deflateZip(Object.entries(parts).map(([path, text]) => ({ path, data: utf8(text) })));
const docx = (body: string, more: Parts = {}): Promise<Uint8Array> =>
  zip({ "word/document.xml": `<w:document><w:body>${body}</w:body></w:document>`, ...more });
const xlsx = (sheet: string, more: Parts = {}): Promise<Uint8Array> =>
  zip({
    "xl/workbook.xml":
      '<workbook><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels":
      '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    "xl/worksheets/sheet1.xml": `<worksheet>${sheet}</worksheet>`,
    ...more,
  });
const rels = (list: string): Parts => ({
  "word/_rels/document.xml.rels": `<Relationships>${list}</Relationships>`,
});
const contentOf = (node: JSONObject | undefined): JSONObject[] =>
  (node?.["content"] ?? []) as JSONObject[];

/** Time of `run` in milliseconds: the limits below are far above what the reader needs, also on a busy computer. */
async function took(run: () => Promise<unknown>): Promise<number> {
  const start = performance.now();
  await run();
  return performance.now() - start;
}

describe("large and unusual Word files", () => {
  it("reads a tag in a time that follows its length", async () => {
    const file = await docx(`<w:p ${"b".repeat(100_000)}/>`);
    expect(await took(() => fromDocx(file))).toBeLessThan(2000);
  }, 60_000);

  it("keeps a cell to the columns a table can have", async () => {
    const file = await docx(
      '<w:tbl><w:tr><w:tc><w:tcPr><w:gridSpan w:val="1000000"/></w:tcPr><w:p/></w:tc></w:tr></w:tbl>',
    );
    const { json } = await fromDocx(file);
    const cell = contentOf(contentOf(contentOf(json)[0])[0])[0];
    expect(cell?.["attrs"]).toMatchObject({ colspan: 64 });
  });

  it("puts only so many empty cells before rows that start further in", async () => {
    const row = '<w:tr><w:trPr><w:gridBefore w:val="64"/></w:trPr></w:tr>';
    const { json } = await fromDocx(await docx(`<w:tbl>${row.repeat(1500)}</w:tbl>`));
    const cells = contentOf(contentOf(json)[0]).reduce((n, r) => n + contentOf(r).length, 0);
    expect(cells).toBe(50_000);
  });

  it("reads fields that never end in a time that follows their number", async () => {
    const open = '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:t>a</w:t></w:r>';
    const file = await docx(`<w:p>${open.repeat(50_000)}</w:p>`);
    expect(await took(() => fromDocx(file))).toBeLessThan(3000);
  }, 60_000);

  it("does not write out a long link title for every run", async () => {
    const run = "<w:r><w:t>a</w:t></w:r>".repeat(6000);
    const file = await docx(
      `<w:p><w:hyperlink r:id="p1" w:tooltip="${"a".repeat(1_000_000)}">${run}</w:hyperlink></w:p>`,
      rels(
        `<Relationship Id="p1" Type="${REL}/hyperlink" Target="https://example.com" TargetMode="External"/>`,
      ),
    );
    expect(await took(() => fromDocx(file))).toBeLessThan(2000);
  }, 60_000);

  it("looks for footnotes in a time that follows the size of their part", async () => {
    const file = await docx("<w:p/>", {
      "word/footnotes.xml": `<w:footnotes><!--${"<w:footnote ".repeat(50_000)}--></w:footnotes>`,
    });
    expect(await took(() => fromDocx(file))).toBeLessThan(2000);
  }, 60_000);

  it("converts a picture once, however many places show it", async () => {
    const file = await docx(
      '<w:p><w:r><w:drawing><a:blip r:embed="p1"/></w:drawing></w:r></w:p>'.repeat(20),
      {
        ...rels(`<Relationship Id="p1" Type="${REL}/image" Target="media/a.png"/>`),
        "word/media/a.png": "a".repeat(1000),
      },
    );
    const convert = vi.spyOn(globalThis, "btoa");
    const { json } = await fromDocx(file, { images: "data-uri" });
    expect(convert).toHaveBeenCalledTimes(1);
    convert.mockRestore();
    const sources = contentOf(json)
      .filter((n) => n["type"] === "image")
      .map((n) => (n["attrs"] as JSONObject)["src"]);
    expect(sources).toHaveLength(20);
    expect(new Set(sources).size).toBe(1);
    expect((await fromDocx(file)).assets).toHaveLength(1);
    const store = vi.fn(async () => "/stored.png");
    const uploaded = await fromDocx(file, { images: store });
    expect(store).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(uploaded.json).split("/stored.png")).toHaveLength(21);
  });

  it("keeps nine levels of a list and the properties a style can have", () => {
    const levels = Array.from({ length: 50 }, (_, i) => `<w:lvl w:ilvl="${i}"/>`).join("");
    const pkg = loadPackage(
      new Map([
        [
          "word/numbering.xml",
          utf8(
            `<w:numbering><w:abstractNum w:abstractNumId="1">${levels}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num></w:numbering>`,
          ),
        ],
        [
          "word/styles.xml",
          utf8(
            `<w:styles><w:style w:styleId="s"><w:rPr><w:b/>${"<w:x/>".repeat(5000)}</w:rPr></w:style></w:styles>`,
          ),
        ],
      ]),
      "asset",
    );
    expect(pkg.numbering.get("1")?.size).toBe(9);
    expect(pkg.styles.get("s")?.rPr?.children).toHaveLength(200);
  });
});

describe("large and unusual Excel files", () => {
  it("shows the plain number for a format that no sheet can have", async () => {
    const file = await xlsx(
      '<sheetData><row r="1"><c r="A1" s="0"><v>7</v></c></row></sheetData>',
      {
        "xl/styles.xml": `<styleSheet><numFmts><numFmt numFmtId="200" formatCode="0${"[$".repeat(2000)}"/></numFmts><cellXfs><xf numFmtId="200"/></cellXfs></styleSheet>`,
      },
    );
    const start = performance.now();
    const { json } = await fromXlsx(file);
    expect(performance.now() - start).toBeLessThan(2000);
    expect(tableRows(contentOf(json)[1] ?? {})).toEqual([["7"]]);
  }, 60_000);

  it("counts the notes of a part once", async () => {
    const file = await xlsx("<sheetData/>", {
      "xl/comments1.xml": "<comments><commentList><comment/><comment/></commentList></comments>",
      "xl/worksheets/_rels/sheet1.xml.rels": `<Relationships>${`<Relationship Type="${REL}/comments" Target="../comments1.xml"/>`.repeat(50)}</Relationships>`,
    });
    const { report } = await fromXlsx(file);
    expect(report.losses.find((l) => l.type === "comment")?.count).toBe(2);
  });

  it("looks at merged cells that lie over each other only so often", async () => {
    const file = await xlsx(
      `<sheetData><row r="1000"><c r="CV1000"><v>1</v></c></row></sheetData><mergeCells>${'<mergeCell ref="A1:CV1000"/>'.repeat(5000)}</mergeCells>`,
    );
    const start = performance.now();
    const { report } = await fromXlsx(file);
    expect(performance.now() - start).toBeLessThan(5000);
    expect(report.losses.find((l) => l.type === "mergedCells")?.count).toBe(5000);
  }, 60_000);

  it("reads as much text of a cell and of a sheet as they can hold, and says when there was more", async () => {
    const rows = Array.from(
      { length: 1200 },
      (_, i) => `<row r="${i + 1}"><c r="A${i + 1}" t="s"><v>0</v></c></row>`,
    ).join("");
    const { sheets } = await fromXlsx(
      await xlsx(`<sheetData>${rows}</sheetData>`, {
        "xl/sharedStrings.xml": `<sst><si><t>${"a".repeat(100_000)}</t></si></sst>`,
      }),
    );
    expect(sheets[0]?.rows[0]?.[0]).toHaveLength(32_767);
    expect(sheets[0]?.rows).toHaveLength(976);
    expect(sheets[0]?.truncated).toBe(true);
  }, 60_000);
});
