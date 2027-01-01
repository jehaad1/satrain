import { FORWARD, isAddress, TEXT } from "../features/block-attrs/forward-runs.ts";
import type { BlockReading, Reading } from "../features/block-attrs/static-reading.ts";
import { strongDir } from "../internal/lazy-marks.ts";
import { type DOMOutputSpec, Fragment, type ProseMark, type ProseNode } from "../kernel/index.ts";
import { isActiveUrl } from "../schema/url-policy.ts";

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
/** Where the words of a mark go. No text and no value can hold it, their `<` is escaped (EC-SEC-13). */
const HOLE = "<>";
const SPECIAL = /[&<>"]/;

function escapeText(text: string): string {
  if (!SPECIAL.test(text)) return text;
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
function escapeAttr(text: string): string {
  return SPECIAL.test(text) ? escapeText(text).replaceAll('"', "&quot;") : text;
}

/** Render a DOMOutputSpec to HTML with `inner` placed at the `0` hole (no DOM required); its element says `more` too. */
function renderSpec(spec: DOMOutputSpec, inner: string, more = ""): string {
  if (typeof spec === "string") return escapeText(spec);
  if (!Array.isArray(spec)) return inner;
  const parts = spec as unknown as readonly [string, ...unknown[]]; // as-ok: an array spec begins with its tag
  const [rawTag, maybe] = parts;
  const tag = rawTag.includes(" ") ? (rawTag.split(" ")[1] ?? rawTag) : rawTag;
  let i = 1;
  let attrs = more;
  if (maybe && typeof maybe === "object" && !Array.isArray(maybe)) {
    for (const [name, value] of Object.entries(maybe as Record<string, unknown>)) {
      if (value === null || value === undefined || value === false) continue;
      const text = String(value);
      if (isActiveUrl(name, text)) continue;
      attrs += value === true ? ` ${name}=""` : ` ${name}="${escapeAttr(text)}"`;
    }
    i = 2;
  }
  if (VOID.has(tag)) return `<${tag}${attrs}>`;
  let body = "";
  for (; i < parts.length; i++) {
    const child = parts[i];
    body += child === 0 ? inner : renderSpec(child as DOMOutputSpec, inner);
  }
  return `<${tag}${attrs}>${body}</${tag}>`;
}

/** What opens and closes a mark. */
interface Wrapper {
  readonly mark: ProseMark;
  readonly open: string;
  readonly close: string;
}

/** What one export knows: how blocks read, whose rules draw them, and what it leaves out. */
interface Writer {
  readonly reading: Reading;
  /** The name of a mark that stays out. */
  readonly hidden?: string | undefined;
  /** One mark stands on many words. */
  readonly wrappers: Map<ProseMark, Wrapper>;
}

function wrapperOf(mark: ProseMark, { wrappers }: Writer): Wrapper {
  let made = wrappers.get(mark);
  if (!made) {
    const html = mark.type.spec.toDOM ? renderSpec(mark.type.spec.toDOM(mark, true), HOLE) : HOLE;
    const [open = "", ...rest] = html.split(HOLE);
    made = { mark, open, close: rest.join(HOLE) };
    wrappers.set(mark, made);
  }
  return made;
}

/** Sealed off, so that it reads from the left in a line from the right. An import reads the same text back. */
const forward = (html: string): string => `<bdi dir="ltr">${html}</bdi>`;

function textOf(node: ProseNode, rtl: boolean | undefined): string {
  const html = escapeText(node.text ?? "");
  if (!rtl) return html;
  return isAddress(node) ? forward(html) : html.replaceAll(FORWARD, forward);
}

/** Without that mark. Where it began or ended, the words are one again: a number in them is read as a whole. */
function without(name: string | undefined, children: readonly ProseNode[]): readonly ProseNode[] {
  const isIt = (mark: ProseMark): boolean => mark.type.name === name;
  if (!name || !children.some(({ marks }) => marks.some(isIt))) return children;
  const bare = children.map((node) => node.mark(node.marks.filter((mark) => !isIt(mark))));
  return Fragment.fromArray(bare).content;
}

function serializeInline(children: readonly ProseNode[], w: Writer, rtl?: boolean): string {
  let out = "";
  const active: Wrapper[] = [];
  for (const node of without(w.hidden, children)) {
    const { marks } = node;
    let keep = 0;
    while (
      keep < active.length &&
      keep < marks.length &&
      active[keep]?.mark.eq(marks[keep] as ProseMark)
    )
      keep++;
    while (active.length > keep) out += active.pop()?.close ?? "";
    for (let i = keep; i < marks.length; i++) {
      const wrapper = wrapperOf(marks[i] as ProseMark, w); // as-ok: `i` is below the length
      out += wrapper.open;
      active.push(wrapper);
    }
    out += node.isText ? textOf(node, rtl) : serializeNode(node, w);
  }
  while (active.length > 0) out += active.pop()?.close ?? "";
  return out;
}

function serializeContent({ content }: Fragment, w: Writer, rtl?: boolean): string {
  if (content.some((n) => n.isInline)) return serializeInline(content, w, rtl);
  let out = "";
  for (const node of content) out += serializeNode(node, w);
  return out;
}

/** Serialize one node (and its subtree) to HTML. */
function serializeNode(node: ProseNode, w: Writer): string {
  const toDOM = node.type.spec.toDOM;
  const read = w.reading(node);
  const inner = node.isLeaf ? "" : serializeContent(node.content, w, read?.rtl);
  let more = "";
  if (read?.attrs)
    for (const [name, value] of Object.entries(read.attrs)) more += ` ${name}="${value}"`;
  const html = toDOM ? renderSpec(toDOM(node), inner, more) : inner;
  return read?.wrap ? read.wrap(html) : html;
}

/** `strongDir(line.textContent)`: nearly always the first run of a line already has a letter. */
function dirOfLine(line: ProseNode): "rtl" | "ltr" | null {
  const first = line.firstChild;
  return (first?.isText && strongDir(first.text ?? "")) || strongDir(line.textContent);
}

const RTL_LINE: BlockReading = { rtl: true };

/** What a line says by itself, without the page it will stand in. */
const byItself: Reading = (node) =>
  TEXT.test(node.type.name) && (node.attrs["dir"] ?? dirOfLine(node)) === "rtl"
    ? RTL_LINE
    : undefined;

/** Serialize a fragment of blocks (a copied slice) to canonical HTML. DOM-free. */
export function serializeFragment(fragment: Fragment): string {
  return serializeContent(fragment, { reading: () => undefined, wrappers: new Map() });
}

/** How {@link docToHTML} writes. */
export interface DocHtmlOptions {
  readonly reading?: ((doc: ProseNode) => Reading) | undefined;
  /** The name of a mark that stays out (comments). */
  readonly hidden?: string | undefined;
}

/** Serialize a document's children (without the `doc` wrapper) to canonical HTML. DOM-free. */
export function docToHTML(doc: ProseNode, options: DocHtmlOptions = {}): string {
  const html = serializeContent(doc.content, {
    reading: options.reading?.(doc) ?? byItself,
    hidden: options.hidden,
    wrappers: new Map(),
  });
  // What a node lists of the rest of the page (a table of contents) its own feature fills in.
  const fill: unknown = doc.type.schema.nodes["toc"]?.spec["satrainHtml"];
  return typeof fill === "function"
    ? (fill as (doc: ProseNode, html: string) => string)(doc, html)
    : html; // as-ok: set by the toc feature
}
