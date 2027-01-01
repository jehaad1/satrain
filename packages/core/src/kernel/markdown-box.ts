import {
  type JSONContent,
  type MarkdownParseHelpers,
  type MarkdownRendererHelpers,
  type MarkdownToken,
  type MarkdownTokenizer,
  parseAttributes,
  serializeAttributes,
} from "@tiptap/core";
import { readFences } from "./markdown-fences.ts";

/** How a box is read and written. */
interface BoxMarkdown {
  readonly markdownTokenizer: MarkdownTokenizer;
  parseMarkdown(token: MarkdownToken, h: MarkdownParseHelpers): JSONContent;
  renderMarkdown(node: JSONContent, h: MarkdownRendererHelpers): string;
}

/** Boxes in boxes: deeper than anyone writes, so signs that nothing closes do not make every one read the whole text. */
const DEEPEST = 100;

/** Where the box that starts before `from` ends: the places of its closing line. Code is skipped when `code` is set. */
function closing(src: string, from: number, code: boolean): { start: number; end: number } | null {
  let level = 1;
  const read = code ? readFences() : null;
  for (let at = from; at < src.length; ) {
    const next = src.indexOf("\n", at);
    const end = next < 0 ? src.length : next;
    const isText = !read || read(src.slice(at, end)).kind === "text";
    if (isText && src.startsWith(":::", at)) {
      const rest = src.slice(at + 3, end).trim();
      if (rest === "") level--;
      else if (/^[\w-]/.test(rest) && !rest.endsWith(":::")) level++;
      if (level === 0) return { start: at, end };
      if (level > DEEPEST) return null;
    }
    at = end + 1;
  }
  return null;
}

/**
 * The Markdown of a box that holds blocks: `:::name {attributes}`, the blocks, `:::`. The reader of the library takes
 * the line under the closing sign for a part of it, and a `:::` inside of code for the end.
 */
export function createBoxMarkdown(name: string, attributes: readonly string[]): BoxMarkdown {
  const opening = new RegExp(`^:::${name}(?:[^\\S\\n]+\\{([^}]*)\\})?[^\\S\\n]*\\n`);
  const begins = new RegExp(`^:::${name}`, "m");
  return {
    parseMarkdown: (token, h) =>
      h.createNode(name, { ...token["attributes"] }, h.parseChildren(token.tokens ?? [])) as never, // as-ok: a node, never a mark
    renderMarkdown: (node, h) => {
      const own = Object.entries(node.attrs ?? {}).filter(([key]) => attributes.includes(key));
      const said = serializeAttributes(Object.fromEntries(own));
      return `:::${name}${said ? ` {${said}}` : ""}\n\n${h.renderChildren(node.content ?? [], "\n\n")}\n\n:::`;
    },
    markdownTokenizer: {
      name,
      level: "block",
      start: (src) => src.search(begins),
      tokenize(src, _tokens, lexer) {
        const open = opening.exec(src);
        if (!open) return undefined;
        const from = open[0].length;
        // Code that nothing ends does not take the rest of the text with it.
        const close = closing(src, from, true) ?? closing(src, from, false);
        if (!close) return undefined;
        // The first block says what the box is (the title of a toggle), so no empty line stands before it.
        const inner = src.slice(from, close.start).replace(/^(?:[^\S\n]*\n)+/, "");
        const tokens: MarkdownToken[] = inner.trim() === "" ? [] : lexer.blockTokens(inner);
        for (const token of tokens) {
          if (token.text && !token.tokens?.length) token.tokens = lexer.inlineTokens(token.text);
          // In an item the parser calls a paragraph "text", which is read as it is written, signs and all.
          if (token.type === "text") token.type = "paragraph";
        }
        while (tokens.at(-1)?.type === "paragraph" && !tokens.at(-1)?.text?.trim()) tokens.pop();
        return {
          type: name,
          raw: src.slice(0, close.end),
          attributes: parseAttributes(open[1] ?? ""),
          content: inner.trim(),
          tokens,
        };
      },
    },
  };
}
