import type {
  JSONContent,
  MarkdownParseHelpers,
  MarkdownRendererHelpers,
  MarkdownToken,
} from "../../kernel/index.ts";

const paragraph = (content: JSONContent[] = []): JSONContent => ({ type: "paragraph", content });

/** What an empty line says when words follow it: without it the first of those would stand on it. */
const EMPTY_LINE = "&nbsp;";

/** A box with nothing behind it, which the parser takes for words. */
const ONLY_BOX = /^\[[ xX]\]\s*$/;
const onlyBox = (token: MarkdownToken): string | null => {
  const [first] = token.tokens ?? [];
  // (With an empty line anywhere in the list the parser calls the words of an item a paragraph.)
  const isLine = first?.type === "text" || first?.type === "paragraph";
  return isLine && ONLY_BOX.test(first.text ?? "") ? (first.text ?? null) : null;
};

/** Has this item a box, and is it ticked? `null` when it has none. */
export const boxOf = (token: MarkdownToken): boolean | null =>
  token["task"]
    ? token["checked"] === true
    : (onlyBox(token)?.toLowerCase().startsWith("[x") ?? null);

/** The blocks of an item in Markdown, without its box: its own line first, then what stands under it. */
export function itemBlocks(token: MarkdownToken, h: MarkdownParseHelpers): JSONContent[] {
  const [first, ...under] = (token.tokens ?? []).filter(({ type }) => type !== "checkbox");
  // Words that no empty line stands before are "text" to the parser, and read as they are written, signs and all.
  const rest = under.map((t) =>
    t.type === "text" && t.tokens?.length ? { ...t, type: "paragraph" } : t,
  );
  const isLine = first?.type === "text" || first?.type === "paragraph";
  const blocks = h.parseBlockChildren ?? h.parseChildren;
  if (!first) return [paragraph()];
  if (onlyBox(token) !== null || (isLine && first.text === EMPTY_LINE)) {
    const more = rest[0]?.type === "space" ? rest.slice(1) : rest;
    return [paragraph(), ...(more.length > 0 ? blocks(more) : [])];
  }
  // "- 1. word" on one line is an item that says "1. word", not a list in a list.
  const isNumber = first.type === "list" && first["ordered"] && !token.text?.trim().includes("\n");
  if (rest.length === 0 && isNumber && first.raw === token.text) {
    const text = token.text ?? "";
    return [
      paragraph(h.parseInline(h.tokenizeInline?.(text) ?? [{ type: "text", raw: text, text }])),
    ];
  }
  const own = first.type === "text" && !under.some((t) => t.type === "paragraph");
  if (own && first.tokens?.length)
    return [paragraph(h.parseInline(first.tokens)), ...(rest.length > 0 ? blocks(rest) : [])];
  return blocks([first, ...rest]);
}

/** The blocks of an item in a list that has no boxes: the one in "1. [x] word" stays as the words it is made of. */
export function itemWithWords(token: MarkdownToken, h: MarkdownParseHelpers): JSONContent[] {
  const content = itemBlocks(token, h);
  const ticked = boxOf(token);
  if (ticked === null) return content;
  const [first, ...rest] = content;
  const box = { type: "text", text: ticked ? "[x] " : "[ ] " };
  return first?.type === "paragraph"
    ? [paragraph([box, ...(first.content ?? [])]), ...rest]
    : [paragraph([box]), ...content];
}

/** A list whose first item has nothing on its line: right under words, its sign would make a heading of them. */
const BARE_START = /^(?:[-+*]|\d+[.)])[^\S\n]*(?:\n|$)/;

/** A line of breaks and nothing else is HTML to a parser, up to the next empty line. */
const ONLY_BREAKS = /^(?:<br\s*\/?>\s*)+$/;

/**
 * Is an empty line needed between two blocks of an item? Without one a block is read as one more line of the quote, the
 * list or the table before it. `last` is `undefined` for the block right under the item's own line.
 */
function areApart(type: string, last: string | undefined): boolean {
  if (last === undefined) return !/List$|^(?:codeBlock|blockquote|callout)$/.test(type);
  return !/List$|^codeBlock$/.test(type) || /^(?:table|blockquote|callout)$/.test(last);
}

/**
 * An item as Markdown: its sign, its own line, and its other blocks under that. A sign with a space and nothing behind
 * it is not read as the beginning of an item, and one empty line behind it ends the item.
 */
export function writeItem(
  node: JSONContent,
  h: MarkdownRendererHelpers,
  marker: string,
  options: { readonly indent: string; readonly isBox?: boolean },
): string {
  const [first, ...rest] = node.content ?? [];
  const words = first ? h.renderChildren([first]) : "";
  const isEmpty = words === "" && options.isBox !== true;
  const under = (text: string, by: string): string => text.replace(/\n(?=[^\n])/g, `\n${by}`);
  let out = marker + under(words, " ".repeat(marker.length));
  if (isEmpty) out = rest[0]?.type === "paragraph" ? marker + EMPTY_LINE : marker.trimEnd();
  let before = words;
  rest.forEach((child, i) => {
    const own = h.renderChild?.(child, i + 1) ?? h.renderChildren([child]);
    const isFirst = isEmpty && i === 0;
    // A table brings empty lines of its own.
    const text = own.replace(/^\n+|\n+$/g, "") || (child.type === "paragraph" ? EMPTY_LINE : "");
    const isApart = isFirst
      ? child.type === "paragraph"
      : areApart(child.type ?? "", rest[i - 1]?.type) ||
        ONLY_BREAKS.test(before) ||
        BARE_START.test(text);
    const lines = text.split("\n").map((line) => (line === "" ? line : options.indent + line));
    out += (isApart ? "\n\n" : "\n") + lines.join("\n");
    before = text;
  });
  return out;
}
