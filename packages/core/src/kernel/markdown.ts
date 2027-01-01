import { MarkdownManager } from "@tiptap/markdown";
import { noBackslashInUrl, noFormula, onlyLines } from "../internal/markdown-text.ts";
import type { KernelExtension } from "./engine.ts";
import { markEdges, writeEdges } from "./markdown-edges.ts";
import { createMarkdownParser } from "./markdown-parser.ts";
import type { JSONContent } from "./tiptap.ts";

/** Markdown ⇄ ProseMirror-JSON codec built from the same extension instances as the editor. */
export interface MarkdownCodec {
  parse(markdown: string): JSONContent;
  serialize(doc: JSONContent): string;
  /** Does an extension say how this node or mark is written? */
  renders(type: string): boolean;
  /** Node types the last `serialize` wrote as plain content, because nothing says how they are written. */
  readonly plain: ReadonlySet<string>;
}

/**
 * Block nodes that Markdown spells inline (`text ![img](u) text`) arrive nested in a paragraph; the schema would drop
 * them silently. Split the paragraph around them instead (no silent loss).
 */
function hoistBlocks(
  node: JSONContent,
  isBlock: (type: string) => boolean | undefined,
): JSONContent {
  const children = node.content;
  if (!children) return node;
  const mapped = children.map((c) => hoistBlocks(c, isBlock));
  if (node.type !== "paragraph" || !mapped.some((c) => c.type && isBlock(c.type)))
    return { ...node, content: mapped };
  const out: JSONContent[] = [];
  let run: JSONContent[] = [];
  const flush = (): void => {
    if (run.length > 0) out.push({ ...node, content: run });
    run = [];
  };
  for (const c of mapped) {
    if (c.type && isBlock(c.type)) {
      flush();
      out.push(c);
    } else run.push(c);
  }
  flush();
  // A paragraph is replaced by several siblings: the caller flattens this marker.
  return { type: "__hoisted__", content: out };
}

const flatten = (node: JSONContent): JSONContent => {
  if (!node.content) return node;
  const content = node.content.flatMap((c) => {
    const f = flatten(c);
    return f.type === "__hoisted__" ? (f.content ?? []) : [f];
  });
  return { ...node, content };
};

/** Rewrite inline nodes bottom-up (`fn` returns the node to keep, or a replacement). */
function mapInline(node: JSONContent, fn: (n: JSONContent) => JSONContent): JSONContent {
  const mapped = node.content
    ? { ...node, content: node.content.map((c) => mapInline(c, fn)) }
    : node;
  return node.type === "text" ? fn(mapped) : mapped;
}

const hasCode = (node: JSONContent): boolean =>
  node.marks?.some((mark) => mark.type === "code") === true;
const hasMoney = (node: JSONContent): boolean =>
  node.type === "mathInline" || node.text?.includes("$") === true;

/**
 * Create a codec; works without a DOM and without an editor instance. `isBlock` answers `undefined` for a type the
 * schema does not have; `ownText` is the text of a node that describes itself; `readHTML` reads a tag with the schema that
 * is there already.
 */
export function createMarkdownCodec(
  extensions: readonly KernelExtension[],
  isBlock: (type: string) => boolean | undefined = () => false,
  inline?: (n: JSONContent) => JSONContent,
  ownText: (n: JSONContent) => string = () => "",
  readHTML?: (html: string) => JSONContent,
): MarkdownCodec {
  const { marked, begin } = createMarkdownParser();
  const manager = new MarkdownManager({ marked, extensions: [...extensions] });
  const renders = (type: string): boolean => manager["getHandlersForNodeType"](type).length > 0;
  const plain = new Set<string>();
  // The library writes nothing at all for a node without a renderer. Its content is written in its place instead.
  const renderAny = manager.renderNodeToMarkdown.bind(manager);
  const render: typeof renderAny = (node, ...where) => {
    const out = renderAny(node, ...where);
    // A break at the very end would be gone.
    if (node.type === "paragraph") {
      // A first line of nothing but breaks would be a block of HTML, and the break at its end no break.
      const end = out.trimEnd().length;
      const lines = onlyLines(
        out
          .replace(/ {2}\n/g, (sign, at: number) =>
            at >= end || out.startsWith("<br>", at + 3) ? "<br>" : sign,
          )
          .replace(/^<br>(?:<br>|\s)*/, (first) => first.replace(/ {2}\n/g, "<br>")),
      );
      const [parent] = where;
      // A task is one line.
      return parent?.type === "taskItem" && parent.content?.[0] === node
        ? lines.replace(/ {2}\n/g, "<br>")
        : lines;
    }
    // Number signs at the end of a heading would be taken for its frame.
    return node.type === "heading" ? out.replace(/ (?=#+\s*$)/, " \\") : out;
  };
  const encode = manager["encodeTextForMarkdown"].bind(manager);
  let line: { readonly of: JSONContent; readonly isMixed: boolean } | undefined;
  manager["encodeTextForMarkdown"] = (text: string, node: JSONContent, parent?: JSONContent) => {
    let encoded = encode(text, node, parent);
    if (hasCode(node) || manager["codeTypes"].has(parent?.type ?? "")) return encoded;
    // A digit right behind a formula would make an amount of money of its last sign.
    if (
      /^\d/.test(text) &&
      parent?.content?.[parent.content.indexOf(node) - 1]?.type === "mathInline"
    )
      encoded = encoded.replace(/^\d/, (digit: string) => `&#${digit.charCodeAt(0)};`);
    if (!text.includes("$")) return noBackslashInUrl(encoded);
    // A second sign in other words of the line (bold ones, code) can end a formula as well.
    if (parent && line?.of !== parent)
      line = { of: parent, isMixed: (parent.content ?? []).filter(hasMoney).length > 1 };
    return noBackslashInUrl(line?.isMixed ? encoded.replaceAll("$", "\\$") : noFormula(encoded));
  };
  manager.renderNodeToMarkdown = (node, parent, index, level, meta) => {
    const { type } = node;
    if (!type || type === "text" || renders(type)) return render(node, parent, index, level, meta);
    plain.add(type);
    const own = ownText(node);
    const content = own ? [{ type: "text", text: own }] : (node.content ?? []);
    if (content.length === 0) return "";
    return content.some((c) => c.type === "text" || isBlock(c.type ?? "") === false)
      ? render({ type: "paragraph", content }, parent, index, level)
      : manager.renderNodes(content, node, "\n\n", index, level);
  };
  if (readHTML) {
    // The library builds the whole schema again for every tag in the text, which takes seconds for a few hundred of them.
    const read = manager["parseHTMLToken"].bind(manager);
    manager["parseHTMLToken"] = (token: { block?: boolean; text?: string; raw?: string }) => {
      const html = token.text || token.raw || "";
      if (!html.trim() || manager["isUnrecognizedHtml"](html)) return read(token);
      const content = readHTML(html).content ?? [];
      if (token.block) return content;
      const inlineContent = manager["toInlineContent"](content);
      return inlineContent.length > 0 ? inlineContent : null;
    };
  }
  return {
    parse: (markdown) => {
      begin();
      const doc = flatten(hoistBlocks(manager.parse(markdown), isBlock));
      return inline ? mapInline(doc, inline) : doc;
    },
    serialize: (doc) => {
      plain.clear();
      return writeEdges(manager.serialize(markEdges(doc)));
    },
    renders,
    plain,
  };
}
