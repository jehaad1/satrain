import { isRecord, type JSONObject, jsonEqual } from "../internal/json.ts";
import type { MarkType, NodeType, ProseMark, ProseNode, Schema } from "../kernel/index.ts";
import { type NormalizeContext, sanitizeTypeAttrs } from "../schema/normalize.ts";

type Attrs = Readonly<Record<string, unknown>>;

// module-state-ok: keyed by the schema, gone with it
const CHECKS = new WeakMap<Schema, NormalizeContext>();

/** What others write into a shared document of this schema is checked before it is a part of the page (EC-SEC-19). */
export function checkShared(ctx: NormalizeContext): void {
  CHECKS.set(ctx.schema, ctx);
}

const DEEPEST = 32;

/** What a saved page can hold: words, yes and no, numbers with an end, and lists and records of these. */
function isJSON(value: unknown, deep = 0): boolean {
  if (value === null || typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "object" || deep > DEEPEST) return false;
  if (Array.isArray(value)) return value.every((v) => isJSON(v, deep + 1));
  return isRecord(value) && Object.values(value).every((v) => isJSON(v, deep + 1));
}

/** Column widths and the like: harmless, and one too many is what two honest people leave behind (EC-SEC-19). */
const isNumbers = (value: unknown): boolean =>
  Array.isArray(value) && value.length <= 100 && value.every((v) => typeof v === "number");

/**
 * The attributes with what could stop a page put right as a load would: a number out of its range (a cell over a
 * million columns), a list or an object where none belongs, and what no saved page can hold. Words stay as they are,
 * also odd ones: a load may drop an icon without a kind, but here one person's page would then not be the same as the
 * others'. Addresses, colors and styles are checked where they are drawn.
 */
function safe(ctx: NormalizeContext, type: NodeType | MarkType, attrs: Attrs): Attrs {
  const entries = Object.entries(attrs).filter(([, value]) => isJSON(value));
  const known = entries.length === Object.keys(attrs).length ? attrs : Object.fromEntries(entries);
  const cleaned = sanitizeTypeAttrs(ctx, type, known) ?? {};
  const specs: Readonly<Record<string, { readonly default?: unknown }>> = type.spec.attrs ?? {};
  /** As a load would have it: what the check leaves out is as if nobody had written it. */
  const loaded = (key: string): unknown => cleaned[key] ?? specs[key]?.default ?? null;
  const wrong = entries.filter(([key, value]) => {
    if (value === null || isNumbers(value) || !Object.hasOwn(specs, key)) return false;
    if (typeof value === "string") return typeof cleaned[key] === "number";
    return !jsonEqual(value, loaded(key));
  });
  if (wrong.length === 0) return known;
  return { ...known, ...Object.fromEntries(wrong.map(([key]) => [key, loaded(key)])) };
}

/** The attributes of a node of a shared document, safe to draw. */
export function cleanNode(schema: Schema, name: string, attrs: Attrs): Attrs {
  const ctx = CHECKS.get(schema);
  const type = schema.nodes[name];
  return ctx && type ? safe(ctx, type, attrs) : attrs;
}

/**
 * A mark of a shared document, with attributes that are safe to draw. `null` when this version does not know it; the
 * text stays.
 * @example
 * ```ts
 * sharedMark(schema, "link", { href: "https://example.com" });
 * ```
 * @since 0.1.0
 */
export function sharedMark(schema: Schema, name: string, attrs: Attrs): ProseMark | null {
  const ctx = CHECKS.get(schema);
  const type = schema.marks[name];
  return type ? type.create(ctx ? safe(ctx, type, attrs) : attrs) : null;
}

/**
 * A step somebody else made, with the same checks. Nothing is taken out of it, so every place in it stays where it is.
 * `page` is the document the step was made for.
 */
export function cleanStep(schema: Schema, step: JSONObject, page: ProseNode | null): JSONObject {
  const ctx = CHECKS.get(schema);
  if (!ctx) return step;
  const mark = (raw: unknown): unknown => {
    const type = isRecord(raw) && schema.marks[String(raw["type"])];
    if (!type || !isRecord(raw["attrs"])) return raw;
    return { ...raw, attrs: safe(ctx, type, raw["attrs"]) };
  };
  const node = (raw: unknown): unknown => {
    if (!isRecord(raw)) return raw;
    const { type, attrs, content, marks } = raw;
    return {
      ...raw,
      ...(isRecord(attrs) ? { attrs: cleanNode(schema, String(type), attrs) } : {}),
      ...(Array.isArray(content) ? { content: content.map(node) } : {}),
      ...(Array.isArray(marks) ? { marks: marks.map(mark) } : {}),
    };
  };
  const { slice, mark: added, stepType, attr, value } = step;
  // One attribute of a node: what it may be depends on the others.
  const changed =
    stepType === "docAttr" ? page : stepType === "attr" ? page?.nodeAt(Number(step["pos"])) : null;
  const name = String(attr);
  return {
    ...step,
    ...(changed
      ? {
          value:
            cleanNode(schema, changed.type.name, { ...changed.attrs, [name]: value })[name] ?? null,
        }
      : {}),
    ...(isRecord(slice) ? { slice: node(slice) } : {}),
    ...(added ? { mark: mark(added) } : {}),
  } as JSONObject; // as-ok: the same step with other values
}
