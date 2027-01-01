import { isAllowedUrl, type JSONObject, writeZip } from "@satrain/core";
import { printColor } from "../docx/colors.ts";
import { cellText, type GridCell, gridOf, tableNode } from "../grid.ts";
import { type DocNode, letterDir, num, SAFE_HREF, str } from "../node.ts";
import { esc } from "../xml.ts";
import { isoToSerial } from "./dates.ts";
import { readNumber } from "./format.ts";
import { type CellLook, HEADER_LOOK, Styles } from "./styles.ts";

const encoder = new TextEncoder();
const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PR = "http://schemas.openxmlformats.org/package/2006/relationships";
const CT = "application/vnd.openxmlformats-officedocument.spreadsheetml";
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
/** More text than this in one cell and Excel does not open the file. */
const MOST = 32_767;

/** Column letters for a zero-based index (`0 → A`, `26 → AA`). */
export function columnLetters(index: number): string {
  let n = index;
  let out = "";
  do {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return out;
}

const refOf = (r: number, c: number): string => `${columnLetters(c)}${r + 1}`;

/** The address all the text of a cell points at. */
function linkOf(cell: DocNode): string | null {
  const found = new Set<string>();
  const walk = (n: DocNode): void => {
    if (n.text !== undefined) found.add(str(n.marks.find((m) => m.type === "link")?.attrs["href"]));
    n.content.forEach(walk);
  };
  walk(cell);
  const [href = ""] = found;
  return found.size === 1 && SAFE_HREF.test(href) && isAllowedUrl(href) ? href : null;
}

/** One `<c>`: a number or a day when a sheet shows exactly the same text for it, or else text; never a formula. */
function cellXml(at: GridCell, ref: string, link: boolean, styles: Styles): string {
  const { cell } = at;
  const text = cellText(cell);
  const side = cell.attrs["align"];
  const fill = printColor(cell.attrs["background"])?.fill;
  const look: CellLook = {
    ...(cell.type === "tableHeader" ? HEADER_LOOK : {}),
    ...(fill ? { fill } : {}),
    ...(side === "left" || side === "center" || side === "right" ? { align: side } : {}),
    link,
  };
  const number = link ? null : (readNumber(text) ?? isoToSerial(text));
  const style = styles.of(number ? { ...look, code: number.code } : look);
  const open = `<c r="${ref}"${style > 0 ? ` s="${style}"` : ""}`;
  if (number) return `${open}><v>${number.value}</v></c>`;
  if (text === "") return `${open}/>`;
  const kept = text.length > MOST ? `${text.slice(0, MOST - 1)}…` : text;
  return `${open} t="inlineStr"><is><t xml:space="preserve">${esc(kept)}</t></is></c>`;
}

/** Width of a column in characters: the one chosen in the text, or what its longest line needs. */
function widthOf(grid: readonly (readonly (GridCell | null)[])[], c: number): number {
  let longest = 0;
  for (const row of grid) {
    const at = row[c];
    if (!at || at.colspan > 1) continue;
    const stored = at.cell.attrs["colwidth"];
    const px = Array.isArray(stored) ? num(stored[0], 0) : 0;
    if (px > 0) return Math.min(255, px / 7);
    for (const line of cellText(at.cell).split("\n")) longest = Math.max(longest, line.length);
  }
  return Math.min(60, Math.max(9, longest + 2));
}

interface Sheet {
  readonly xml: string;
  readonly links: readonly string[];
}

function sheetOf(table: DocNode, styles: Styles): Sheet {
  const grid = gridOf(table);
  const merges: string[] = [];
  const links: string[] = [];
  const marks: string[] = [];
  const rows = grid.map((row, r) => {
    const cells = row.map((at, c) => {
      const ref = refOf(r, c);
      if (!at) return `<c r="${ref}"/>`; // under a merged cell: Excel writes these too, and some readers count them
      if (at.colspan > 1 || at.rowspan > 1)
        merges.push(`${ref}:${refOf(r + at.rowspan - 1, c + at.colspan - 1)}`);
      const href = linkOf(at.cell);
      if (href) marks.push(`<hyperlink ref="${ref}" r:id="rId${links.push(href)}"/>`);
      return cellXml(at, ref, href !== null, styles);
    });
    return `<row r="${r + 1}">${cells.join("")}</row>`;
  });
  const columns = Math.max(1, ...grid.map((row) => row.length));
  const widths = Array.from(
    { length: columns },
    (_, c) =>
      `<col min="${c + 1}" max="${c + 1}" width="${widthOf(grid, c).toFixed(2)}" customWidth="1"/>`,
  );
  const dir = table.attrs["dir"];
  const rtl = (dir === "rtl" || dir === "ltr" ? dir : letterDir(table)) === "rtl";
  const headed =
    grid.length > 1 && grid[0]?.every((at) => at === null || at.cell.type === "tableHeader");
  const pane = headed
    ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
    : "";
  return {
    links,
    xml: [
      `<worksheet xmlns="${NS}" xmlns:r="${R}">`,
      `<sheetViews><sheetView workbookViewId="0"${rtl ? ' rightToLeft="1"' : ""}>${pane}</sheetView></sheetViews>`,
      `<cols>${widths.join("")}</cols>`,
      `<sheetData>${rows.join("")}</sheetData>`,
      merges.length > 0
        ? `<mergeCells count="${merges.length}">${merges.map((ref) => `<mergeCell ref="${ref}"/>`).join("")}</mergeCells>`
        : "",
      marks.length > 0 ? `<hyperlinks>${marks.join("")}</hyperlinks>` : "",
      "</worksheet>",
    ].join(""),
  };
}

/**
 * A document table (or a database kept in the document) as a one-sheet `.xlsx`. Merged cells, column widths, cell
 * colors, alignment and the direction go along; the header row is bold and stays in sight. A text that is a number or
 * a day becomes one only when the sheet shows it exactly the same, so `007` and phone numbers stay text. Cells are
 * never formulas, so untrusted content cannot execute in the spreadsheet. One cell holds 32,767 characters, one link.
 *
 * @example
 * ```tsx
 * import { csvToTable, tableToXlsx } from "@satrain/export";
 *
 * const bytes = tableToXlsx(csvToTable("name,city\nSara,Riyadh"), "People");
 * ```
 * @since 0.1.0
 */
export function tableToXlsx(table: JSONObject, sheetName = "Sheet1"): Uint8Array {
  const styles = new Styles();
  const sheet = sheetOf(tableNode(table), styles);
  const name = esc(sheetName.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet1");
  const rel = (id: number, type: string, target: string, more = ""): string =>
    `<Relationship Id="rId${id}" Type="${R}/${type}" Target="${esc(target)}"${more}/>`;
  const rels = (list: readonly string[]): string =>
    `<Relationships xmlns="${PR}">${list.join("")}</Relationships>`;
  const files = [
    {
      path: "[Content_Types].xml",
      text: `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${CT}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${CT}.styles+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${CT}.worksheet+xml"/></Types>`,
    },
    { path: "_rels/.rels", text: rels([rel(1, "officeDocument", "xl/workbook.xml")]) },
    {
      path: "xl/workbook.xml",
      text: `<workbook xmlns="${NS}" xmlns:r="${R}"><sheets><sheet name="${name}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      path: "xl/_rels/workbook.xml.rels",
      text: rels([rel(1, "worksheet", "worksheets/sheet1.xml"), rel(2, "styles", "styles.xml")]),
    },
    { path: "xl/styles.xml", text: styles.xml(NS) },
    { path: "xl/worksheets/sheet1.xml", text: sheet.xml },
    ...(sheet.links.length > 0
      ? [
          {
            path: "xl/worksheets/_rels/sheet1.xml.rels",
            text: rels(
              sheet.links.map((href, i) => rel(i + 1, "hyperlink", href, ' TargetMode="External"')),
            ),
          },
        ]
      : []),
  ];
  return writeZip(files.map((f) => ({ path: f.path, data: encoder.encode(HEAD + f.text) })));
}
