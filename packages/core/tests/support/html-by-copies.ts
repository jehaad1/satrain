/**
 * How a document became HTML before it was read from its nodes: five walks, each with a copy of the page. Kept as it was,
 * so that a test can say that the short way writes the same, byte by byte.
 */
import { FORWARD, isAddress, TEXT } from "../../src/features/block-attrs/forward-runs.ts";
import type { Reading } from "../../src/features/block-attrs/static-reading.ts";
import type { ContentEngine } from "../../src/index.ts";
import type { JSONObject } from "../../src/internal/json.ts";
import { strongDir } from "../../src/internal/lazy-marks.ts";
import type { DOMOutputSpec, Fragment, ProseMark, ProseNode } from "../../src/kernel/index.ts";
import { renderable } from "../../src/schema/renderable.ts";
import { withoutBlobUrls, withoutMarks } from "../../src/schema/strip-marks.ts";
import { isActiveUrl } from "../../src/schema/url-policy.ts";

// module-state-ok: immutable lookup table, never mutated
const VOID = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);
const HOLE = "\u0000";

function escapeText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
function escapeAttr(text: string): string {
  return escapeText(text).replaceAll('"', "&quot;");
}

/** Render a DOMOutputSpec to HTML with `inner` placed at the `0` hole (no DOM required); its element says `more` too. */
function renderSpec(spec: DOMOutputSpec, inner: string, more = ""): string {
  if (typeof spec === "string") return escapeText(spec);
  if (!Array.isArray(spec)) return inner;
  const [rawTag, ...rest] = spec as unknown as [string, ...unknown[]];
  const tag = rawTag.includes(" ") ? (rawTag.split(" ")[1] ?? rawTag) : rawTag;
  let i = 0;
  let attrs = more;
  const maybe = rest[0];
  if (maybe && typeof maybe === "object" && !Array.isArray(maybe)) {
    for (const [name, value] of Object.entries(maybe as Record<string, unknown>)) {
      if (value === null || value === undefined || value === false) continue;
      if (isActiveUrl(name, String(value))) continue;
      attrs += value === true ? ` ${name}=""` : ` ${name}="${escapeAttr(String(value))}"`;
    }
    i = 1;
  }
  if (VOID.has(tag)) return `<${tag}${attrs}>`;
  let body = "";
  for (; i < rest.length; i++) {
    const child = rest[i];
    body += child === 0 ? inner : renderSpec(child as DOMOutputSpec, inner);
  }
  return `<${tag}${attrs}>${body}</${tag}>`;
}

function markWrapper(mark: ProseMark): [string, string] {
  const toDOM = mark.type.spec.toDOM;
  if (!toDOM) return ["", ""];
  const html = renderSpec(toDOM(mark, true), HOLE);
  const at = html.indexOf(HOLE);
  return at < 0 ? [html, ""] : [html.slice(0, at), html.slice(at + 1)];
}

/** Sealed off, so that it reads from the left in a line from the right. An import reads the same text back. */
const forward = (html: string): string => `<bdi dir="ltr">${html}</bdi>`;

function textOf(node: ProseNode, rtl: boolean | undefined): string {
  const html = escapeText(node.text ?? "");
  if (!rtl) return html;
  return isAddress(node) ? forward(html) : html.replaceAll(FORWARD, forward);
}

function serializeInline(fragment: Fragment, reading: Reading, rtl?: boolean): string {
  let out = "";
  let active: Array<{ mark: ProseMark; close: string }> = [];
  fragment.forEach((node) => {
    const marks = node.marks;
    let keep = 0;
    while (
      keep < active.length &&
      keep < marks.length &&
      active[keep]?.mark.eq(marks[keep] as ProseMark)
    )
      keep++;
    while (active.length > keep) out += active.pop()?.close ?? "";
    for (let i = keep; i < marks.length; i++) {
      const mark = marks[i] as ProseMark;
      const [open, close] = markWrapper(mark);
      out += open;
      active.push({ mark, close });
    }
    out += node.isText ? textOf(node, rtl) : serializeNode(node, reading);
  });
  while (active.length > 0) out += active.pop()?.close ?? "";
  active = [];
  return out;
}

function serializeContent(fragment: Fragment, reading: Reading, rtl?: boolean): string {
  let inline = false;
  fragment.forEach((n) => {
    if (n.isInline) inline = true;
  });
  if (inline) return serializeInline(fragment, reading, rtl);
  let out = "";
  fragment.forEach((n) => {
    out += serializeNode(n, reading);
  });
  return out;
}

/** Serialize one node (and its subtree) to HTML. */
function serializeNode(node: ProseNode, reading: Reading): string {
  const toDOM = node.type.spec.toDOM;
  const { attrs = {}, rtl, wrap } = reading(node) ?? {};
  const inner = node.isLeaf ? "" : serializeContent(node.content, reading, rtl);
  let more = "";
  for (const [name, value] of Object.entries(attrs)) more += ` ${name}="${value}"`;
  const html = toDOM ? renderSpec(toDOM(node), inner, more) : inner;
  return wrap ? wrap(html) : html;
}

/** What a line says by itself, without the page it will stand in. */
const byItself: Reading = (node) =>
  TEXT.test(node.type.name)
    ? { rtl: (node.attrs["dir"] ?? strongDir(node.textContent)) === "rtl" }
    : undefined;

/** Serialize a document's children (without the `doc` wrapper) to canonical HTML. DOM-free. */
function docToHTML(doc: ProseNode, reading?: (doc: ProseNode) => Reading): string {
  const html = serializeContent(doc.content, reading?.(doc) ?? byItself);
  // What a node lists of the rest of the page (a table of contents) its own feature fills in.
  const fill: unknown = doc.type.schema.nodes["toc"]?.spec["satrainHtml"];
  return typeof fill === "function"
    ? (fill as (doc: ProseNode, html: string) => string)(doc, html)
    : html; // as-ok: set by the toc feature
}

/** The HTML of `json` by the long way. */
export function htmlByCopies(
  { compiled }: ContentEngine,
  json: JSONObject,
  reading?: (doc: ProseNode) => Reading,
): string {
  const plain = withoutBlobUrls(
    compiled.features.has("comment") ? (withoutMarks(json, "comment") as JSONObject) : json,
  );
  const { schema, sanitizers, limits } = compiled;
  return docToHTML(schema.nodeFromJSON(renderable(plain, { schema, sanitizers, limits })), reading);
}
