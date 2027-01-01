import { convertCell } from "../convert.ts";
import type { CellValue, Field, FieldType, Row } from "../model.ts";
import { cellOf, isEmpty, isFormulaError, type ValueContext } from "../values.ts";
import { fileUrl } from "./file-url.ts";

/** Our own cells on the clipboard, beside the text and the table that other programs read. */
export const CELLS_MIME = "application/x-satrain-cells";

/** Cells as they are stored: a paste within the editor gets the values, not what they look like. */
export interface CopiedCells {
  readonly fields: readonly Field[];
  readonly rows: readonly (readonly CellValue[])[];
  /** Whole rows were copied (they are pasted from the first column on). */
  readonly whole: boolean;
}

/** The copied cells as text for the clipboard. */
export function packCells(
  fields: readonly Field[],
  rows: readonly Row[],
  ctx: ValueContext,
  whole: boolean,
): string {
  const cells = rows.map((row) =>
    fields.map((f): CellValue => {
      const v = cellOf(row, f, ctx);
      return isFormulaError(v) ? null : v;
    }),
  );
  return JSON.stringify({ v: 1, fields, rows: cells, whole });
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

/** A cell value from the clipboard, which any page can write: only the shapes a cell can hold, files with safe addresses. */
function cleanValue(v: unknown): CellValue {
  if (v === null || typeof v === "string" || typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (Array.isArray(v)) {
    if (v.every((x) => typeof x === "string")) return v;
    return v.flatMap((x) =>
      isRecord(x) &&
      typeof x["name"] === "string" &&
      typeof x["url"] === "string" &&
      fileUrl(x["url"]) !== null
        ? [
            {
              name: x["name"],
              url: x["url"],
              ...(typeof x["size"] === "number" ? { size: x["size"] } : {}),
              ...(typeof x["mime"] === "string" ? { mime: x["mime"] } : {}),
            },
          ]
        : [],
    );
  }
  if (isRecord(v) && typeof v["start"] === "string")
    return { start: v["start"], ...(typeof v["end"] === "string" ? { end: v["end"] } : {}) };
  return null;
}

/** Read {@link packCells} back; `null` when it is not ours or is broken. */
export function unpackCells(text: string): CopiedCells | null {
  try {
    const raw: unknown = JSON.parse(text);
    if (!isRecord(raw) || raw["v"] !== 1) return null;
    const { fields, rows, whole } = raw;
    if (!Array.isArray(fields) || !Array.isArray(rows)) return null;
    const known = fields.every(
      (f) => isRecord(f) && typeof f["id"] === "string" && typeof f["type"] === "string",
    );
    if (!known) return null;
    return {
      fields: fields.map((f) =>
        Array.isArray(f.options) || !CHOICE.has(f.type) ? f : { ...f, options: [] },
      ),
      rows: rows.map((r) => (Array.isArray(r) ? r.map(cleanValue) : [])),
      whole: whole === true,
    };
  } catch {
    return null;
  }
}

// module-state-ok: a constant list, never written
const CHOICE = new Set<FieldType>(["select", "multiSelect"]);

/** The copied value for a target field: as it is where the types agree, converted elsewhere. `undefined`: leave the cell. */
export function pastedValue(
  from: Field,
  to: Field,
  value: CellValue,
  ctx: ValueContext,
): CellValue | undefined {
  if (isEmpty(value)) return null;
  const next = convertCell(from, to, value, ctx);
  return next === null ? undefined : next;
}
