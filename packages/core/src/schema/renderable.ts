import { isRecord, type JSONObject, jsonEqual } from "../internal/json.ts";
import type { MarkType, NodeType, ProseMark, ProseNode } from "../kernel/index.ts";
import { DEFAULT_LIMITS } from "./limits.ts";
import { GENERIC, type NormalizeContext, normalizeDoc, type Sanitizers } from "./normalize.ts";
import { isBlobUrl } from "./strip-marks.ts";

/**
 * An export leaves out the address of bytes that only one tab holds, and comments, also of words kept in an attribute.
 * Is there anything like that in `value`, or is it too deep to say?
 */
const needsCopy = (value: unknown, depth = 0): boolean => {
  if (typeof value !== "object" || value === null) return false;
  for (const key in value) {
    const v = (value as Record<string, unknown>)[key]; // as-ok: one of its own keys
    if (
      (key === "src" && isBlobUrl(v)) ||
      (key === "marks" && Array.isArray(v)) ||
      depth > 30 ||
      needsCopy(v, depth + 1)
    )
      return true;
  }
  return false;
};

/**
 * Would {@link normalizeDoc} leave the types and the attributes of this node as they are? Allocates nothing for the
 * result: a document that was loaded before is only read. `live`: these are the nodes of a page in an editor, and the
 * question is whether they may be written out as they stand; `false` also for what is rare and needs a copy.
 */
export function isClean(raw: unknown, ctx: NormalizeContext, live = false, depth = 0): boolean {
  if (!isRecord(raw)) return false;
  const { schema, sanitizers, limits = DEFAULT_LIMITS } = ctx;
  const { text, attrs, marks } = raw;
  const typeOf = ({ type }: Readonly<Record<string, unknown>>): unknown =>
    live ? (type as NodeType).name : type; // as-ok: a node and a mark have a type
  const name = typeOf(raw);
  if (live && (needsCopy(attrs) || (marks as ProseMark[]).some((m) => needsCopy(m.attrs))))
    return false; // as-ok: a node
  if (name === "text")
    return (
      typeof text === "string" &&
      text !== "" &&
      (marks === undefined ||
        (Array.isArray(marks) &&
          marks.every(
            (m: unknown) =>
              isRecord(m) && cleanType(typeOf(m), m["attrs"], schema.marks, sanitizers.marks),
          )))
    );
  const content = live ? (raw as unknown as ProseNode).children : raw["content"]; // as-ok: a node
  return (
    cleanType(name, attrs, schema.nodes, sanitizers.nodes) &&
    (content == null ||
      (Array.isArray(content) &&
        depth <= limits.maxDepth &&
        !(live && depth > 40) &&
        content.every((c: unknown) => isClean(c, ctx, live, depth + 1))))
  );
}

/** Is this a kind the schema knows, and would its attributes stay as they are? */
function cleanType(
  name: unknown,
  attrs: unknown,
  types: Readonly<Record<string, NodeType | MarkType>>,
  sanitizers: Sanitizers["nodes"] | Sanitizers["marks"],
): boolean {
  if (typeof name !== "string" || !Object.hasOwn(types, name)) return false;
  if (!isRecord(attrs)) return true; // every attribute has its default
  const specs = types[name]?.spec.attrs ?? {};
  const sanitizer = sanitizers.get(name);
  const kept: Record<string, unknown> = {};
  for (const key of Object.keys(attrs)) {
    if (!Object.hasOwn(specs, key)) continue; // never reaches the node
    const value = attrs[key];
    const generic = Object.hasOwn(GENERIC, key) ? GENERIC[key] : undefined;
    if (value != null && generic && generic(value) !== value) return false;
    if (sanitizer) kept[key] = value;
  }
  if (!sanitizer) return true;
  const cleaned = sanitizer(kept);
  return (
    cleaned !== null &&
    Object.keys(kept).every(
      (k) => kept[k] == null || Object.is(kept[k], cleaned[k]) || jsonEqual(kept[k], cleaned[k]),
    )
  );
}

/**
 * JSON that is safe to render, for documents that may never have been loaded: the input itself when nothing in it has
 * to change, otherwise what loading it gives (unknown nodes leave their text, attributes are checked), without new ids.
 */
export function renderable(json: JSONObject, ctx: NormalizeContext): JSONObject {
  if (isClean(json, ctx)) return json;
  const doc = json["type"] === "doc" ? json : { type: "doc", content: [json] };
  const { newId: _, ...rest } = ctx;
  // Rendering never cuts a long document short.
  const limits = { ...(ctx.limits ?? DEFAULT_LIMITS), maxBlocks: Number.POSITIVE_INFINITY };
  return normalizeDoc(doc, { ...rest, limits }).json;
}
