import type { JSONObject } from "../internal/json.ts";
import { isRecord } from "../internal/json.ts";
import type { ProseNode, Schema } from "../kernel/index.ts";
import { diffText } from "../versions/diff.ts";

/**
 * What a model cannot write back (a mention, a picture with its size, a database, a table with merged cells) is handed
 * over as a short token: `⟦2: @Sara⟧`. The model moves the token around; the real thing takes its place afterwards.
 */
const TOKEN = /⟦\s*(\d+)[^⟦⟧]*⟧/g;

/** Nodes without text of their own that Markdown writes and reads without a loss. */
// module-state-ok: immutable list of names
const WRITTEN: ReadonlySet<string> = new Set([
  "hardBreak",
  "divider",
  "mathInline",
  "mathBlock",
  "toc",
  "pageBreak",
]);

const merged = (table: ProseNode): boolean => {
  let found = false;
  table.descendants((n) => {
    if (Number(n.attrs["colspan"] ?? 1) > 1 || Number(n.attrs["rowspan"] ?? 1) > 1) found = true;
    return !found;
  });
  return found;
};

/** Is this node handed to the model as a token? */
function isKept(node: ProseNode): boolean {
  if (node.isText || WRITTEN.has(node.type.name)) return false;
  if (node.isLeaf || node.isAtom || node.attrs["src"] || node.attrs["url"]) return true;
  return node.type.name === "table" && merged(node);
}

function labelOf(node: ProseNode): string {
  const { attrs } = node;
  const words = ["label", "char", "value", "alt", "title", "name", "url"]
    .map((key) => attrs[key])
    .find((v): v is string => typeof v === "string" && v !== "");
  const label = (node.textContent || words || "").replace(/[^\p{L}\p{N}\p{S}\s@#.:/-]/gu, " ");
  const short = label.replace(/\s+/g, " ").trim().slice(0, 60);
  return node.isInline ? short || node.type.name : `${node.type.name}${short ? ` ${short}` : ""}`;
}

/** Hides words that may not leave the editor (the redaction policy). */
export type Redact = (text: string) => string;

const marksOf = (node: ProseNode): JSONObject => {
  const { marks } = node.toJSON() as JSONObject; // as-ok: node JSON
  return marks ? { marks } : {};
};
const linkOf = (node: ProseNode): string =>
  node.marks.map((m) => String(m.attrs["href"] ?? "")).join("");

/**
 * Words the policy hides become tokens too: the model never sees them, and they come back as they were instead of as
 * "[redacted]". They are looked for before Markdown is written, where `ada_l@…` has a backslash in the middle.
 */
function hideWords(node: ProseNode, kept: JSONObject[], redact: Redact): JSONObject[] {
  const marks = marksOf(node);
  const own = node.text ?? "";
  const token = (text: string, shown: string): JSONObject => {
    kept.push({ type: "text", text, ...marks });
    const label = shown.replace(/[⟦⟧[\]]/g, "").trim();
    return { type: "text", text: `⟦${kept.length}: ${label || "hidden"}⟧` };
  };
  const shown = redact(own);
  const link = linkOf(node);
  if (redact(link) !== link) return [token(own, shown)];
  if (shown === own) return [{ type: "text", text: own, ...marks }];
  const out: JSONObject[] = [];
  let gone = "";
  let come = "";
  const flush = (): void => {
    if (gone) out.push(token(gone, come));
    gone = "";
    come = "";
  };
  for (const op of diffText(own, shown)) {
    if (op.op === "delete") gone += op.text;
    else if (op.op === "insert") come += op.text;
    else {
      flush();
      out.push({ type: "text", text: op.text, ...marks });
    }
  }
  flush();
  return out;
}

/** The same without a way back: for text that is only read. */
export function redactNode(node: ProseNode, redact: Redact): JSONObject {
  const json = node.toJSON() as JSONObject; // as-ok: node JSON
  if (node.isText) return { ...json, text: redact(node.text ?? "") || " " };
  if (node.childCount > 0) json["content"] = node.children.map((c) => redactNode(c, redact));
  return json;
}

/** Replace what cannot be written by tokens; the originals go to `kept` (token 1 is `kept[0]`). */
export function putTokens(node: ProseNode, kept: JSONObject[], redact?: Redact): JSONObject {
  if (isKept(node)) {
    kept.push(node.toJSON() as JSONObject); // as-ok: node JSON
    const text = { type: "text", text: `⟦${kept.length}: ${labelOf(node)}⟧` };
    return node.isInline ? text : { type: "paragraph", content: [text] };
  }
  const json = node.toJSON() as JSONObject; // as-ok: node JSON
  if (node.childCount > 0) json["content"] = putAll(node.children, kept, redact);
  return json;
}

/** {@link putTokens} for nodes that stand side by side (one of them can become several). */
export const putAll = (
  nodes: readonly ProseNode[],
  kept: JSONObject[],
  redact?: Redact,
): JSONObject[] =>
  nodes.flatMap((n) =>
    n.isText && redact ? hideWords(n, kept, redact) : [putTokens(n, kept, redact)],
  );

/**
 * Put the originals back where the model left their tokens. A token nobody knows is dropped. With `all`, blocks whose
 * token is missing come back at the end: a picture is never lost because a model forgot it.
 */
export function takeTokens(
  blocks: readonly JSONObject[],
  kept: readonly JSONObject[],
  schema: Schema,
  all: boolean,
): readonly JSONObject[] {
  if (kept.length === 0) return blocks;
  const used = new Set<number>();
  const isBlock = (i: number): boolean => {
    const type = schema.nodes[String(kept[i]?.["type"])];
    return type !== undefined && !type.isInline;
  };
  const inline = (node: JSONObject, after: JSONObject[]): JSONObject[] => {
    const text = node["text"];
    if (typeof text !== "string") return [node];
    const out: JSONObject[] = [];
    let at = 0;
    const words = (end: number): void => {
      if (end > at) out.push({ ...node, text: text.slice(at, end) });
    };
    for (const hit of text.matchAll(TOKEN)) {
      words(hit.index);
      at = hit.index + hit[0].length;
      const i = Number(hit[1]) - 1;
      const original = kept[i];
      if (!original) continue;
      if (!isBlock(i)) out.push(original);
      else if (!used.has(i)) after.push(original);
      used.add(i);
    }
    words(text.length);
    return out;
  };
  const walk = (node: JSONObject): JSONObject[] => {
    const content = node["content"];
    if (!Array.isArray(content)) return [node];
    const children = content.filter(isRecord) as JSONObject[]; // as-ok: nodes hold nodes
    if (!schema.nodes[String(node["type"])]?.inlineContent)
      return [{ ...node, content: children.flatMap(walk) }];
    const after: JSONObject[] = [];
    const rest = children.flatMap((c) => inline(c, after));
    const empty = rest.every((c) => typeof c["text"] === "string" && c["text"].trim() === "");
    const had = children.length > 0;
    return [
      ...(empty && had && node["type"] === "paragraph" ? [] : [{ ...node, content: rest }]),
      ...after,
    ];
  };
  const out = blocks.flatMap(walk);
  if (all) out.push(...kept.filter((_, i) => isBlock(i) && !used.has(i)));
  return out;
}
