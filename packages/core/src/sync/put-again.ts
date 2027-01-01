import { Fragment, ProseNode, type Transaction } from "../kernel/index.ts";
import { matches } from "./letters.ts";
import { changeOf } from "./merge-line.ts";

/** These words without their formats. */
function bare(words: Fragment): Fragment {
  const out: ProseNode[] = [];
  words.forEach((node) => void out.push(node.mark([])));
  return Fragment.fromArray(out);
}

/** Gives the words that are there the formats of these, which are the same words. */
function dress(tr: Transaction, from: number, words: Fragment): void {
  words.forEach((node, offset) => {
    const [start, end] = [from + offset, from + offset + node.nodeSize];
    tr.doc.nodesBetween(start, end, (old, pos) => {
      if (!old.isInline) return true;
      for (const mark of old.marks)
        if (!mark.isInSet(node.marks))
          tr.removeMark(Math.max(start, pos), Math.min(end, pos + old.nodeSize), mark);
      return false;
    });
    for (const mark of node.marks) tr.addMark(start, end, mark);
  });
}

/** With more pieces than this the words are others, whatever letters they share. */
const PIECES = 16;

/** Letters that are in both, by their place in `old`. No character of two units is cut. */
function kept(old: string, now: string): readonly number[] {
  const match = [...matches(old, now)];
  for (let i = 0; i < old.length; i++) {
    if (!/[\ud800-\udbff]/.test(old[i] ?? "")) continue;
    const [high = -1, low = -1] = [match[i], match[i + 1]];
    if (high < 0 || low !== high + 1) match.fill(-1, i, i + 2);
    i++;
  }
  return match;
}

const textOf = (words: Fragment): string => words.textBetween(0, words.size, "", "\ufffc");

/** Words in a line become these. Those that are there stay, and get the formats they have here. */
function putWords(tr: Transaction, from: number, to: number, words: Fragment): void {
  const old = tr.doc.slice(from, to).content;
  const isLine = words.firstChild?.isInline && old.firstChild?.isInline;
  if (isLine && bare(old).eq(bare(words))) {
    dress(tr, from, words);
    return;
  }
  const [was, is] = isLine ? [textOf(old), textOf(words)] : ["", ""];
  const edits: { from: number; to: number; words: Fragment }[] = [];
  let [a, b] = [0, 0];
  const upTo = (i: number, k: number): void => {
    if (i > a || k > b) edits.push({ from: from + a, to: from + i, words: words.cut(b, k) });
  };
  const match = `${was}${is}`.includes("\ufffc") ? [] : kept(was, is);
  match.forEach((k, i) => {
    if (k < 0) return;
    upTo(i, k);
    [a, b] = [i + 1, k + 1];
  });
  upTo(old.size, words.size);
  if (b === 0 || edits.length > PIECES) {
    tr.replaceWith(from, to, words);
    return;
  }
  for (const one of edits.toReversed()) tr.replaceWith(one.from, one.to, one.words);
  dress(tr, from, words);
}

/**
 * Puts this in the place of what is there, and writes no more than differs. Words that are written again although they
 * are there are new ones to everybody else: what somebody does to the old ones at that moment (an Enter in the middle of
 * them) brought them back beside the new ones.
 */
export function putAgain(
  tr: Transaction,
  { from, to, node }: { from: number; to: number; node: ProseNode | Fragment | null },
): void {
  const old = node instanceof ProseNode && to > from ? tr.doc.nodeAt(from) : null;
  const isLine =
    node instanceof ProseNode && old?.isTextblock && node.isTextblock && old.nodeSize === to - from;
  const $from = tr.doc.resolve(from);
  const fits =
    isLine &&
    node.type.validContent(old.content) &&
    $from.parent.canReplaceWith($from.index(), $from.index() + 1, node.type);
  if (fits) {
    if (!old.sameMarkup(node)) tr.setNodeMarkup(from, node.type, node.attrs, node.marks);
    const change = changeOf(old.content, node.content);
    if (!change) return;
    const words = node.content.cut(change.from, change.newTo);
    putWords(tr, from + 1 + change.from, from + 1 + change.to, words);
  } else if (node instanceof Fragment) putWords(tr, from, to, node);
  else tr.replaceWith(from, to, node ?? []);
}
