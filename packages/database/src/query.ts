import { matchesFilter } from "./filter.ts";
import type {
  CellValue,
  Field,
  GroupInfo,
  GroupSpec,
  Row,
  RowPage,
  RowQuery,
  SortSpec,
} from "./model.ts";
import {
  cellOf,
  cellText,
  compareCells,
  computedType,
  dateText,
  type FormulaErrorValue,
  foldText,
  isBlank,
  isFormulaError,
  isolated,
  optionLabel,
  type ValueContext,
  wallSpan,
} from "./values.ts";

/** Rows of one group (a multi-select row appears in every group it belongs to). */
export interface RowGroup {
  /** Option id / value, or `null` for "no value". */
  readonly key: string | null;
  readonly rows: readonly Row[];
}

const fieldMap = (fields: readonly Field[]): ReadonlyMap<string, Field> =>
  new Map(fields.map((f) => [f.id, f]));

/** What the values of a field are grouped as. */
const groupedAs = (field: Field): "number" | "day" | "yesNo" | "many" | "text" => {
  const kind = computedType(field);
  if (field.type === "number" || field.type === "rating" || kind === "number") return "number";
  if (
    field.type === "date" ||
    field.type === "createdAt" ||
    field.type === "updatedAt" ||
    kind === "date"
  )
    return "day";
  if (field.type === "checkbox" || kind === "boolean") return "yesNo";
  return ["multiSelect", "relation", "person"].includes(field.type) ? "many" : "text";
};

/**
 * Group keys a cell belongs to (`[null]` when empty): the id of an option, a linked row or a person, a number as it is
 * stored, the day of a date (`2026-03-04`), `"true"` or `"false"`, or the text itself.
 */
export function groupKeysOf(
  field: Field,
  value: CellValue | FormulaErrorValue,
  ctx: ValueContext,
): readonly (string | null)[] {
  const as = groupedAs(field);
  if (as === "yesNo" && !isFormulaError(value)) return [value === true ? "true" : "false"];
  if (isBlank(field, value)) return [null];
  if (isFormulaError(value)) return [GROUP_ERROR];
  if (as === "day") {
    const span = wallSpan(field, value);
    return [span ? new Date(span[0]).toISOString().slice(0, 10) : null];
  }
  if (as === "many" && Array.isArray(value)) return [...new Set(value.map(String))];
  if (Array.isArray(value)) return [cellText(field, value, ctx)];
  return [String(value)];
}

/** The key of the rows whose formula has no value. */
export const GROUP_ERROR = "#ERR";

/** What stands over a group; `null` where it takes words of the interface (no value, yes or no, a row that is gone). */
export function groupText(field: Field, key: string | null, ctx: ValueContext): string | null {
  if (key === null || key === GROUP_ERROR) return null;
  if (field.type === "relation") return ctx.titleOf?.(field.target, key) ?? null;
  if (field.type === "person" || field.type === "createdBy" || field.type === "updatedBy")
    return ctx.nameOf?.(key) ?? key;
  switch (groupedAs(field)) {
    case "yesNo":
      return null;
    case "day":
      return dateText(key, ctx.locale, false);
    case "number":
      return isolated(field, cellText(field, Number(key), ctx), ctx.locale);
    default:
      return isolated(field, optionLabel(field, key), ctx.locale);
  }
}

/** The order of two groups by what they stand for: numbers up, days forward, names by letter. */
function byValue(field: Field, ctx: ValueContext): (a: string, b: string) => number {
  const as = groupedAs(field);
  if (as === "number") return (a, b) => Number(a) - Number(b);
  if (as !== "many" && as !== "text") return (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const collator = new Intl.Collator(ctx.locale, { numeric: true, sensitivity: "base" });
  const name = (key: string): string =>
    (field.type === "relation"
      ? ctx.titleOf?.(field.target, key)
      : ["person", "createdBy", "updatedBy"].includes(field.type)
        ? ctx.nameOf?.(key)
        : key) ?? key;
  return (a, b) => collator.compare(name(a), name(b));
}

/**
 * Split rows into groups for a board / grouped table. Option fields list every option (empty ones too, unless
 * `hideEmpty`) in the option order, a check box both its sides, and any other field its values in their own order
 * (backwards when `sort` sorts by it backwards). An explicit `spec.order` comes first; the "no value" group is listed
 * last and only when it has rows.
 *
 * @example
 * groupRows(rows, fields, { field: "status" }, ctx) // [{ key: "todo", rows: [...] }, …]
 * @since 0.1.0
 */
export function groupRows(
  rows: readonly Row[],
  fields: readonly Field[],
  spec: GroupSpec,
  ctx: ValueContext,
  sort: readonly SortSpec[] = [],
): readonly RowGroup[] {
  const field = fieldMap(fields).get(spec.field);
  if (!field) return [{ key: null, rows }];
  const buckets = new Map<string | null, Row[]>();
  const order: (string | null)[] = [];
  const touch = (key: string | null): Row[] => {
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
      order.push(key);
    }
    return list;
  };
  if (field.type === "select" || field.type === "multiSelect")
    for (const o of field.options) touch(o.id);
  else if (groupedAs(field) === "yesNo") for (const side of ["false", "true"]) touch(side);
  for (const row of rows)
    for (const key of groupKeysOf(field, cellOf(row, field, ctx), ctx)) touch(key).push(row);
  const explicit = spec.order ?? [];
  const options =
    field.type === "select" || field.type === "multiSelect"
      ? new Map(field.options.map((o, i) => [o.id, i]))
      : null;
  const compare = byValue(field, ctx);
  const back = !options && sort.find((s) => s.field === field.id)?.dir === "desc" ? -1 : 1;
  /** Groups put in their place by hand, then the values, then what has none. */
  const rank = (k: string | null): number => {
    if (k === null) return Number.MAX_SAFE_INTEGER;
    const at = explicit.indexOf(k);
    if (at >= 0) return at;
    if (k === GROUP_ERROR) return explicit.length + order.length + 1;
    return explicit.length + (options ? (options.get(k) ?? options.size) : 0);
  };
  const sorted = [...order].sort((a, b) => {
    const by = rank(a) - rank(b);
    return by !== 0 || a === null || b === null ? by : compare(a, b) * back;
  });
  return sorted
    .filter((k) =>
      k === null
        ? (buckets.get(k)?.length ?? 0) > 0
        : !spec.hideEmpty || (buckets.get(k)?.length ?? 0) > 0,
    )
    .map((key) => ({ key, rows: buckets.get(key) ?? [] }));
}

/** 0: a value to sort by; 1: an error; 2: nothing. */
const noValue = (field: Field, value: CellValue | FormulaErrorValue): number =>
  field.type === "checkbox" ? 0 : isBlank(field, value) ? 2 : isFormulaError(value) ? 1 : 0;

/** Stable multi-key sort; what has no value (an error, then nothing) is last in both directions; ties keep the manual `order`. */
export function sortRows(
  rows: readonly Row[],
  fields: readonly Field[],
  sort: readonly SortSpec[],
  ctx: ValueContext,
): readonly Row[] {
  const map = fieldMap(fields);
  const collator = new Intl.Collator(ctx.locale, { numeric: true, sensitivity: "base" });
  const keys = sort.flatMap((s) => {
    const field = map.get(s.field);
    return field ? [{ field, dir: s.dir === "desc" ? -1 : 1 }] : [];
  });
  return [...rows].sort((a, b) => {
    for (const { field, dir } of keys) {
      const va = cellOf(a, field, ctx);
      const vb = cellOf(b, field, ctx);
      const last = noValue(field, va) - noValue(field, vb);
      if (last !== 0) return last;
      const c = compareCells(field, va, vb, collator, ctx) ?? 0;
      if (c !== 0) return c * dir;
    }
    return a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  });
}

/** Filter + search (no sorting or paging): also what charts and summaries run over. */
export function filterRows(
  rows: readonly Row[],
  fields: readonly Field[],
  query: Pick<RowQuery, "filter" | "search">,
  ctx: ValueContext,
): readonly Row[] {
  const map = fieldMap(fields);
  const needle = query.search?.trim() ? foldText(query.search.trim(), ctx.locale) : "";
  return rows.filter((row) => {
    if (!matchesFilter(row, query.filter, map, ctx)) return false;
    if (!needle) return true;
    return fields.some((f) =>
      foldText(cellText(f, cellOf(row, f, ctx), ctx), ctx.locale).includes(needle),
    );
  });
}

/**
 * The whole query pipeline over in-memory rows (what `memoryDatabaseAdapter` and "fetch everything" adapters use):
 * filter → search → sort → group order → page. Pure and deterministic (`ctx.now` is injected).
 *
 * @example
 * const page = evaluateQuery(rows, fields, { limit: 50, sort: [{ field: "due", dir: "asc" }] }, ctx);
 * @since 0.1.0
 */
export function evaluateQuery(
  rows: readonly Row[],
  fields: readonly Field[],
  query: RowQuery,
  ctx: ValueContext,
): RowPage {
  const filtered = filterRows(rows, fields, query, ctx);
  let ordered = sortRows(filtered, fields, query.sort ?? [], ctx);
  let groups: readonly GroupInfo[] | undefined;
  if (query.group) {
    const grouped = groupRows(ordered, fields, query.group, ctx, query.sort);
    groups = grouped.map((g) => ({ key: g.key, count: g.rows.length }));
    const seen = new Set<string>();
    ordered = grouped
      .flatMap((g) => g.rows)
      .filter((r) => {
        if (seen.has(r.id)) return false;
        seen.add(r.id);
        return true;
      });
  }
  const start = query.cursor ? Math.max(0, Number.parseInt(query.cursor, 10) || 0) : 0;
  const end = start + Math.max(1, query.limit);
  const pageRows = ordered.slice(start, end);
  const computed = rollupValues(pageRows, fields, ctx);
  return {
    rows: pageRows,
    nextCursor: end < ordered.length ? String(end) : null,
    totalCount: ordered.length,
    ...(groups ? { groups } : {}),
    ...(computed ? { computed } : {}),
  };
}

/** Rollup values of the rows on a page (`undefined` when the database has no rollups): what `RowPage.computed` carries. */
function rollupValues(
  rows: readonly Row[],
  fields: readonly Field[],
  ctx: ValueContext,
): NonNullable<RowPage["computed"]> | undefined {
  const rollups = fields.filter((f) => f.type === "rollup");
  if (rollups.length === 0 || !ctx.computed) return undefined;
  const out: Record<string, Record<string, CellValue | FormulaErrorValue>> = {};
  for (const row of rows) {
    const mine: Record<string, CellValue | FormulaErrorValue> = {};
    for (const f of rollups) {
      const v = ctx.computed.get(row.id)?.[f.id];
      if (v !== undefined) mine[f.id] = v;
    }
    out[row.id] = mine;
  }
  return out;
}
