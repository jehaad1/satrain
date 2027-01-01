import type { Loss } from "@satrain/core";
import { type JSONObject, SatrainError } from "@satrain/core";
import { tableFrom } from "../grid.ts";
import { SAFE_HREF } from "../node.ts";
import { elements, first, parseXml, textOf, type XmlElement } from "../xml.ts";
import { DEFAULT_ZIP_LIMITS, readZipAsync, type ZipLimits } from "../zip.ts";
import { type Book, formatsOf, readGrid, type Tally } from "./sheet.ts";

export { columnOf } from "./sheet.ts";

/** Options of {@link fromXlsx}. */
export interface XlsxImportOptions {
  readonly maxSheets?: number;
  readonly maxRows?: number;
  readonly maxCols?: number;
  /** Use the first row as header cells (default true). */
  readonly header?: boolean;
  readonly limits?: ZipLimits;
}

/** One imported sheet. */
export interface XlsxSheet {
  readonly name: string;
  /** Cell text, row-major, rectangular (`""` for empty cells). */
  readonly rows: readonly (readonly string[])[];
  readonly truncated: boolean;
}

/** What the workbook had that a table cannot hold. */
export interface XlsxImportReport {
  readonly format: "xlsx";
  readonly level: "L2";
  readonly losses: readonly Loss[];
}

/** Result of {@link fromXlsx}. */
export interface XlsxImport {
  /** A document: per visible sheet a heading with the sheet name and a table. */
  readonly json: JSONObject;
  readonly sheets: readonly XlsxSheet[];
  readonly report: XlsxImportReport;
}

type Files = ReadonlyMap<string, Uint8Array>;

/** Cells of all sheets together, the empty ones too: already more than a page can show. */
const MOST_CELLS = 500_000;

const decoder = new TextDecoder();
const part = (files: Files, path: string): XmlElement | undefined => {
  const data = files.get(path);
  return data ? parseXml(decoder.decode(data)) : undefined;
};

/** Shared strings (plain and rich text; phonetic runs are ignored). */
function sharedStrings(root: XmlElement | undefined): string[] {
  return elements(root, "si").map((si) => {
    const direct = first(si, "t");
    if (direct) return textOf(direct);
    return elements(si, "r")
      .map((r) => {
        const t = first(r, "t");
        return t ? textOf(t) : "";
      })
      .join("");
  });
}

/** What a sheet refers to: links that lead out, and the notes on its cells. */
function relationsOf(
  files: Files,
  path: string,
): { readonly links: ReadonlyMap<string, string>; readonly comments: number } {
  const slash = path.lastIndexOf("/") + 1;
  const links = new Map<string, string>();
  let comments = 0;
  const counted = new Set<string>();
  const rels = part(files, `${path.slice(0, slash)}_rels/${path.slice(slash)}.rels`);
  for (const { attrs } of elements(rels, "Relationship")) {
    const target = attrs["Target"] ?? "";
    const type = attrs["Type"] ?? "";
    if (type.endsWith("/hyperlink") && SAFE_HREF.test(target)) links.set(attrs["Id"] ?? "", target);
    if (type.endsWith("/comments")) {
      const name = target.slice(target.lastIndexOf("/") + 1);
      if (counted.has(name)) continue;
      counted.add(name);
      const notes = part(files, `xl/${name}`) ?? part(files, `xl/comments/${name}`);
      comments += Math.max(1, elements(first(notes, "commentList"), "comment").length);
    }
  }
  return { links, comments };
}

function lossesOf(tally: Tally): Loss[] {
  const loss = (type: string, count: number): Loss[] =>
    count > 0 ? [{ kind: "node", type, attrs: ["*"], count }] : [];
  return [
    ...loss("formula", tally.formulas),
    ...loss("mergedCells", tally.merged),
    ...loss("hiddenSheet", tally.hiddenSheets),
    ...loss("truncated", tally.truncated),
    ...loss("cellError", tally.errors),
    ...loss("comment", tally.comments),
    ...loss("drawing", tally.drawings),
    { kind: "node", type: "cellFormatting", attrs: ["*"], count: 1 },
  ];
}

/**
 * Import an Excel `.xlsx`: every visible sheet becomes a heading and a table. Strings (shared, inline, rich), numbers
 * as their format shows them (`15%`, `1,200.50`), booleans, links, merged cells, the direction of the sheet and
 * **dates** (recognized from the cell's number format and written as ISO text without a time zone) are read.
 * **Formulas are never evaluated or kept: their cached values are.** Formulas, hidden sheets, errors (`#DIV/0!` kept as
 * text), notes, pictures and charts, and other formatting are reported as lost.
 * Hostile workbooks are bounded (zip caps, XML depth/nodes, 20 sheets × 5 000 rows × 100 columns).
 *
 * @example
 * const { json, sheets, report } = await fromXlsx(new Uint8Array(await file.arrayBuffer()));
 * @since 0.1.0
 */
export async function fromXlsx(
  bytes: Uint8Array,
  options: XlsxImportOptions = {},
): Promise<XlsxImport> {
  const maxSheets = options.maxSheets ?? 20;
  const most = { rows: options.maxRows ?? 5000, cols: options.maxCols ?? 100 };
  const entries = await readZipAsync(bytes, options.limits ?? DEFAULT_ZIP_LIMITS);
  const files = new Map(entries.map((e) => [e.path, e.data]));
  const workbook = part(files, "xl/workbook.xml");
  if (!workbook)
    throw new SatrainError("E_SCHEMA", "Not a spreadsheet: xl/workbook.xml is missing.");
  const rels = new Map(
    elements(part(files, "xl/_rels/workbook.xml.rels"), "Relationship").map((r) => [
      r.attrs["Id"] ?? "",
      r.attrs["Target"] ?? "",
    ]),
  );
  const tally: Tally = {
    formulas: 0,
    merged: 0,
    hiddenSheets: 0,
    truncated: 0,
    errors: 0,
    comments: 0,
    drawings: 0,
  };
  const book: Book = {
    strings: sharedStrings(part(files, "xl/sharedStrings.xml")),
    formats: formatsOf(part(files, "xl/styles.xml")),
    system1904: first(workbook, "workbookPr")?.attrs["date1904"] === "1",
    tally,
    room: { cells: Math.max(MOST_CELLS, most.rows * most.cols) },
  };

  const sheets: XlsxSheet[] = [];
  const content: JSONObject[] = [];
  for (const s of elements(first(workbook, "sheets"), "sheet")) {
    if (s.attrs["state"] === "hidden" || s.attrs["state"] === "veryHidden") {
      tally.hiddenSheets++;
      continue;
    }
    if (sheets.length >= maxSheets) {
      tally.truncated++;
      continue;
    }
    const target = rels.get(s.attrs["id"] ?? "") ?? "";
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
    // The part name comes from the (untrusted) rels file: it may only address a file inside the package.
    const root = path.includes("..") ? undefined : part(files, path);
    if (!root) continue;
    const { links, comments } = relationsOf(files, path);
    const { cells, truncated } = readGrid(root, book, links, most);
    tally.comments += comments;
    tally.drawings += elements(root, "drawing").length;
    if (truncated) tally.truncated++;
    const name = s.attrs["name"] ?? `Sheet${sheets.length + 1}`;
    const rows = cells.map((row) => row.map((cell) => cell?.text ?? ""));
    sheets.push({ name, rows, truncated });
    const view = first(first(root, "sheetViews"), "sheetView");
    content.push(
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: name }] },
      tableFrom(cells, {
        header: options.header !== false,
        rtl: view?.attrs["rightToLeft"] === "1" ? true : undefined,
      }),
    );
  }
  return {
    json: { type: "doc", content: content.length > 0 ? content : [{ type: "paragraph" }] },
    sheets,
    report: { format: "xlsx", level: "L2", losses: lossesOf(tally) },
  };
}
