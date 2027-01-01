import type { JSONContent } from "./tiptap.ts";

/** Stands before a sign that is written as a number (`&#116;`); no text has it. */
const NUMBERED = "\uFDD0";
const EMPHASIS = /^(?:bold|italic|strike)$/;
const SIGN = /^[\p{P}\p{S}]/u;
// An emoji is a sign for some readers and a letter for others: it is written as a number too.
const WORD = /^(?:[^\s\p{P}\p{S}]|\p{Extended_Pictographic})/u;
/** The last sign, whole: a pattern for signs that ends with `$` misses emoji in V8. */
const lastOf = (text: string): string => [...text.slice(-2)].at(-1) ?? "";

const names = (node: JSONContent): string[] => (node.marks ?? []).map((mark) => mark.type);
/** Does an emphasis of `a` stop before `b`? */
const stops = (a: JSONContent, b: JSONContent): boolean => {
  const next = names(b);
  return names(a).some((name) => EMPHASIS.test(name) && !next.includes(name));
};
const isWords = (node: JSONContent | undefined): node is JSONContent & { text: string } =>
  typeof node?.text === "string" && !names(node).includes("code");

function apart(content: readonly JSONContent[]): JSONContent[] {
  return content.map((node, i) => {
    if (!isWords(node)) return node;
    const [before, after] = [content[i - 1], content[i + 1]];
    let { text } = node;
    if (isWords(after) && stops(after, node) && SIGN.test(after.text)) {
      const last = lastOf(text);
      if (WORD.test(last)) text = `${text.slice(0, -last.length)}${NUMBERED}${last}`;
    }
    if (isWords(before) && stops(before, node) && SIGN.test(lastOf(before.text)))
      text = text.replace(WORD, `${NUMBERED}$&`);
    // An address goes on up to the next space, with the signs of the words that follow.
    const at = text.lastIndexOf("://");
    if (after?.text && !/^\s/.test(after.text) && at > 0 && !/[\s<]/.test(text.slice(at)))
      text = `${text.slice(0, at)}${NUMBERED}${text.slice(at)}`;
    return text === node.text ? node : { ...node, text };
  });
}

/**
 * Bold words that end with a sign and have a letter right behind them (`**Note:**words`) are not bold for a reader of
 * Markdown. The letter is written as a number then, which every reader shows as the letter.
 */
export function markEdges(node: JSONContent): JSONContent {
  const { content } = node;
  if (!content) return node;
  if (content.some((child) => child.type === "text"))
    return content.length > 1 ? { ...node, content: apart(content) } : node;
  return { ...node, content: content.map(markEdges) };
}

/** Writes the letters that {@link markEdges} found. */
export const writeEdges = (markdown: string): string =>
  markdown.replace(/\uFDD0+(.?)/gsu, (_all, sign: string) =>
    sign ? `&#${sign.codePointAt(0)};` : "",
  );
