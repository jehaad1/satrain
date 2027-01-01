import { decodeText, type JSONObject, type Loss, startsFormula } from "@satrain/core";
import { cellText, gridOf, tableFrom, tableNode } from "./grid.ts";

/** An amount runs nothing: `-5`, `-1,200.50`, `-5%`. */
const AMOUNT = /^-\d[\d.,]*%?$/;

/** One CSV field: quoted when needed (RFC 4180) and neutralized against spreadsheet formula injection. */
function field(value: string, guard: boolean): string {
  const safe = guard && startsFormula(value) && !AMOUNT.test(value) ? `'${value}` : value;
  // `;` and tab are quoted too: readers that sniff the delimiter must never mistake a cell for a separator.
  return /[",;\t\r\n]/.test(safe) || safe !== safe.trim() ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** The text that {@link field} was given: the sign that keeps a formula from running is not part of it. */
const unguarded = (text: string): string =>
  text.startsWith("'") && startsFormula(text.slice(1)) ? text.slice(1) : text;

/**
 * Rows of a table node, or of a database kept in the document, as plain text. Every cell is in its own column: the
 * places a merged cell reaches over are empty. A cell with several blocks has one line for each.
 */
export function tableRows(table: JSONObject): string[][] {
  return gridOf(tableNode(table)).map((row) => row.map((at) => (at ? cellText(at.cell) : "")));
}

/** Options of {@link tableToCsv}. */
export interface CsvOptions {
  /** Prefix cells that start with `= + - @` so a spreadsheet never evaluates them (default on). */
  readonly formulaGuard?: boolean;
  /** Line ending (default `\r\n`, as RFC 4180). */
  readonly eol?: "\r\n" | "\n";
  /** Start with a UTF-8 mark: Excel needs it to read Arabic and accents (default off). */
  readonly bom?: boolean;
}

/**
 * A document table as CSV (UTF-8, quoted per RFC 4180, formula-injection guarded by default).
 *
 * @example
 * tableToCsv(tableNode); // 'Name,Qty\r\nApple,3\r\n'
 * @since 0.1.0
 */
export function tableToCsv(table: JSONObject, options: CsvOptions = {}): string {
  const eol = options.eol ?? "\r\n";
  const lines = tableRows(table).map((row) =>
    row.map((v) => field(v, options.formulaGuard !== false)).join(","),
  );
  return `${options.bom ? "\ufeff" : ""}${lines.join(eol)}${eol}`;
}

/** The separator of the first record: the candidate that occurs most **outside quotes** (comma wins ties). */
function sniffSeparator(src: string): string {
  const counts = new Map<string, number>([
    [",", 0],
    [";", 0],
    ["\t", 0],
  ]);
  let quoted = false;
  for (const ch of src) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && (ch === "\n" || ch === "\r")) break;
    else if (!quoted && counts.has(ch)) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  }
  let best = ",";
  for (const [candidate, n] of counts) if (n > (counts.get(best) ?? 0)) best = candidate;
  return best;
}

/**
 * Parse CSV (RFC 4180: quotes, doubled quotes, embedded newlines; a UTF-8 BOM is ignored; `,` `;` or tab separators are detected).
 * @example
 * ```tsx
 * import { parseCsv } from "@satrain/export";
 *
 * parseCsv("name,city\nSara,Riyadh"); // [["name", "city"], ["Sara", "Riyadh"]]
 * ```
 */
export function parseCsv(text: string): string[][] {
  const all = text.startsWith("﻿") ? text.slice(1) : text;
  // Excel may say the separator in a line of its own.
  const said = /^sep=([^\r\n])(?:\r\n|\r|\n)/i.exec(all);
  const src = said ? all.slice(said[0].length) : all;
  const sep = said?.[1] ?? sniffSeparator(src);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i] as string; // as-ok: i < length
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === "") quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Options of {@link csvToTable}. */
export interface CsvImportOptions {
  /** Rows read at most (default 5000). */
  readonly maxRows?: number;
  /** Columns read at most (default 100). */
  readonly maxCols?: number;
  /** Told when rows (`tableRow`) or filled cells (`tableCell`) were beyond the limits. */
  readonly onLoss?: (losses: readonly Loss[]) => void;
}

/**
 * CSV as a Satrain `table`: the first row is the header row, ragged rows are padded, lines of a cell are paragraphs,
 * and columns of numbers line up at their end. Give the bytes of a file rather than its text, and files that are not
 * UTF-8 (what Excel writes on Windows) are read too. Limits guard against huge input; `onLoss` says what they cut.
 * @example
 * ```tsx
 * import { csvToTable } from "@satrain/export";
 *
 * editor.setContent({ type: "doc", content: [csvToTable("name,city\nSara,Riyadh")] });
 * ```
 */
export function csvToTable(text: string | Uint8Array, options: CsvImportOptions = {}): JSONObject {
  const maxRows = options.maxRows ?? 5000;
  const maxCols = options.maxCols ?? 100;
  const all = parseCsv(typeof text === "string" ? text : decodeText(text).text);
  const kept = all.slice(0, maxRows);
  const beyond = kept.reduce((n, r) => n + r.slice(maxCols).filter((v) => v !== "").length, 0);
  const losses = [
    { type: "tableRow", count: all.length - kept.length },
    { type: "tableCell", count: beyond },
  ].flatMap(({ type, count }): Loss[] =>
    count > 0 ? [{ kind: "node", type, attrs: ["*"], count }] : [],
  );
  if (losses.length > 0) options.onLoss?.(losses);
  const rows = kept.map((r) => r.slice(0, maxCols));
  const width = Math.max(
    1,
    rows.reduce((most, r) => Math.max(most, r.length), 0),
  );
  const cells = rows.map((r) =>
    Array.from({ length: width }, (_, c) => ({
      text: unguarded(r[c] ?? ""),
    })),
  );
  return tableFrom(cells.length > 0 ? cells : [[{ text: "" }]], { header: cells.length > 0 });
}
