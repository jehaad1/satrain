import type { DatabaseContent } from "@satrain/core";
import type { CellValue, DatabaseSchema, Field, Row, View } from "./model.ts";

/** A whole database: what a document keeps of one that has no other home. */
export interface StoredDatabase {
  readonly schema: DatabaseSchema;
  readonly rows: readonly Row[];
}

// module-state-ok: immutable
const VIEW_TYPES: ReadonlySet<string> = new Set<View["type"]>([
  "table",
  "board",
  "list",
  "gallery",
  "calendar",
  "timeline",
  "chart",
]);
// module-state-ok: immutable
const FIELD_TYPES: ReadonlySet<string> = new Set<Field["type"]>([
  "text",
  "number",
  "select",
  "multiSelect",
  "date",
  "checkbox",
  "url",
  "email",
  "phone",
  "person",
  "files",
  "rating",
  "formula",
  "relation",
  "rollup",
  "createdAt",
  "updatedAt",
  "createdBy",
  "updatedBy",
]);

const time = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Read what a document holds. A field or view of a kind this version does not know is left out of sight, never guessed. */
export function readStored(content: DatabaseContent): StoredDatabase | null {
  const fields = content.schema.fields.filter((f) => {
    const options = f["options"];
    return (
      typeof f["name"] === "string" &&
      FIELD_TYPES.has(String(f["type"])) &&
      (options === undefined || Array.isArray(options)) &&
      (f["type"] !== "formula" || typeof f["expression"] === "string") &&
      (!/select/i.test(String(f["type"])) || Array.isArray(options))
    );
  }) as unknown as readonly Field[]; // as-ok: checked above
  const views = content.schema.views.filter(
    (v) =>
      typeof v["name"] === "string" &&
      VIEW_TYPES.has(String(v["type"])) &&
      Array.isArray(v["visibleFields"]),
  ) as unknown as readonly View[]; // as-ok: checked above
  if (fields.length === 0 || views.length === 0) return null;
  return {
    schema: { name: content.schema.name, fields, views },
    rows: content.rows.map((r, i) => {
      const more = r as Readonly<Record<string, unknown>>; // as-ok: optional parts are checked one by one
      return {
        id: r.id,
        order: typeof r.order === "number" && Number.isFinite(r.order) ? r.order : (i + 1) * 1024,
        values: r.values as Readonly<Record<string, CellValue>>, // as-ok: cells show any JSON as text
        createdAt: time(more["createdAt"]),
        updatedAt: time(more["updatedAt"]),
        ...(typeof more["createdBy"] === "string" ? { createdBy: more["createdBy"] } : {}),
        ...(typeof more["updatedBy"] === "string" ? { updatedBy: more["updatedBy"] } : {}),
      };
    }),
  };
}

/** The entries of a list that this version left out of sight when it read them. */
const unread = <T extends { readonly id?: unknown }>(
  before: readonly T[],
  read: readonly { readonly id: string }[] | undefined,
): readonly T[] => {
  const known = new Set(read?.map((x) => x.id));
  return before.filter((x) => !known.has(String(x.id)));
};

/**
 * What the document gets. `before` is what it held: fields and views of a kind that only a newer version knows stay in
 * it, so that opening a page in an older one never loses them.
 */
export function writeStored(db: StoredDatabase, before?: DatabaseContent): DatabaseContent {
  const read = before && readStored(before);
  const keep = before && read ? before.schema : null;
  return {
    schema: {
      ...db.schema,
      fields: [...db.schema.fields, ...(keep ? unread(keep.fields, read?.schema.fields) : [])],
      views: [...db.schema.views, ...(keep ? unread(keep.views, read?.schema.views) : [])],
    },
    rows: db.rows,
  } as unknown as DatabaseContent; // as-ok: the typed form of the same JSON
}

/**
 * The databases that a document keeps itself, in the order they appear: hand them to your own store when a page outgrows
 * them, then remove `data` from the blocks.
 *
 * @example
 * for (const { databaseId, schema, rows } of storedDatabases(editor.getJSON()))
 *   await myStore.importDatabase(databaseId, schema, rows);
 * @since 0.1.0
 */
export function storedDatabases(
  document: unknown,
): readonly (StoredDatabase & { readonly databaseId: string })[] {
  const found = new Map<string, StoredDatabase & { readonly databaseId: string }>();
  const visit = (node: unknown): void => {
    if (typeof node !== "object" || node === null) return;
    const { type, attrs, content } = node as {
      readonly type?: unknown;
      readonly attrs?: { readonly databaseId?: unknown; readonly data?: DatabaseContent | null };
      readonly content?: unknown;
    }; // as-ok: read as unknown parts
    if (type === "database" && typeof attrs?.databaseId === "string" && attrs.data) {
      const db = readStored(attrs.data);
      if (db && !found.has(attrs.databaseId))
        found.set(attrs.databaseId, { databaseId: attrs.databaseId, ...db });
    }
    if (Array.isArray(content)) for (const child of content) visit(child);
  };
  visit(document);
  return [...found.values()];
}
