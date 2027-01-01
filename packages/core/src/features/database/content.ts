import { isRecord, type JSONObject } from "../../internal/json.ts";

/**
 * A small database that lives in the document itself (`data` of a `database` block): what `@satrain/database` keeps when
 * the host gives it no adapter. The engine only looks at the names it needs for exports; the package reads the rest.
 */
export interface DatabaseContent {
  readonly schema: {
    readonly name: string;
    readonly fields: readonly Readonly<Record<string, unknown>>[];
    readonly views: readonly Readonly<Record<string, unknown>>[];
  };
  readonly rows: readonly {
    readonly id: string;
    readonly order: number;
    readonly values: Readonly<Record<string, unknown>>;
  }[];
}

const named = (v: unknown): boolean => isRecord(v) && typeof v["id"] === "string";

/** The value when it has the shape of a stored database, else `null` (nothing half-readable gets into a document). */
export function databaseContent(value: unknown): DatabaseContent | null {
  if (!isRecord(value) || !isRecord(value["schema"]) || !Array.isArray(value["rows"])) return null;
  const { name, fields, views } = value["schema"];
  const readable =
    typeof name === "string" &&
    Array.isArray(fields) &&
    fields.every(named) &&
    Array.isArray(views) &&
    views.length > 0 &&
    views.every(named) &&
    value["rows"].every((r) => named(r) && isRecord((r as JSONObject)["values"])); // as-ok: `named` saw a record
  return readable ? (value as unknown as DatabaseContent) : null; // as-ok: checked above
}

/** What a cell says as text; values that are worked out (formulas, rollups) or point elsewhere have none. */
function cellText(field: Readonly<Record<string, unknown>>, value: unknown): string {
  if (value === null || value === undefined || value === false) return "";
  if (value === true) return "✓";
  if (Array.isArray(value)) return value.map((v) => cellText(field, v)).join(", ");
  if (isRecord(value))
    return typeof value["start"] === "string"
      ? [value["start"], value["end"]].filter(Boolean).join(" – ")
      : String(value["name"] ?? "");
  const options = Array.isArray(field["options"]) ? field["options"].filter(isRecord) : [];
  return String(options.find((o) => o["id"] === value)?.["label"] ?? value);
}

// module-state-ok: immutable
const UNWRITTEN: ReadonlySet<string> = new Set(["formula", "rollup", "relation"]);

/** A stored database as a plain table (header row, one row per record), for formats that have no databases. */
export function databaseTable(value: unknown): JSONObject | null {
  const data = databaseContent(value);
  if (!data) return null;
  const fields = data.schema.fields.filter((f) => !UNWRITTEN.has(String(f["type"])));
  const row = (type: "tableCell" | "tableHeader", texts: readonly string[]): JSONObject => ({
    type: "tableRow",
    content: texts.map((text) => ({
      type,
      content: [{ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) }],
    })),
  });
  return {
    type: "table",
    content: [
      row(
        "tableHeader",
        fields.map((f) => String(f["name"] ?? "")),
      ),
      ...[...data.rows]
        .sort((a, b) => a.order - b.order)
        .map((r) =>
          row(
            "tableCell",
            fields.map((f) => cellText(f, r.values[String(f["id"])])),
          ),
        ),
    ],
  } as JSONObject; // as-ok: plain JSON
}
