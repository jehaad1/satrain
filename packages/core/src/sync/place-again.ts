import { Fragment, type ProseNode, type ResolvedPos } from "../kernel/index.ts";
import { idOf } from "./merge-line.ts";

/** Every node in it. */
export function inside(node: ProseNode | Fragment | undefined): readonly ProseNode[] {
  const out: ProseNode[] = [];
  node?.descendants((child) => void out.push(child));
  return out;
}

/** This block without the parts that are not to be written again; whole where it cannot be without them. */
export function without(node: ProseNode, isLeft: (part: ProseNode) => boolean): ProseNode {
  if (node.isTextblock || node.isLeaf) return node;
  const kept = node.children
    .filter((child) => !isLeft(child) || !inside(child).every((n) => !idOf(n) || isLeft(n)))
    .map((child) => without(child, isLeft))
    .filter((child) => child.isTextblock || child.isLeaf || child.childCount > 0);
  const content = Fragment.fromArray(kept);
  return node.type.validContent(content) ? node.copy(content) : node;
}

/**
 * The block as it can stand at this place: as it is, or as an item of the list that is here now. `isFree`: an item
 * whose line is in no list any more is a line too.
 */
export function fitted(
  node: ProseNode,
  $at: ResolvedPos,
  isFree: boolean,
): ProseNode | Fragment | null {
  const { parent } = $at;
  const at = $at.index();
  if (parent.canReplaceWith(at, at, node.type)) return node;
  // Only a part of something (an item, a row) changes its kind: a block of the page is what its writer made it.
  if (parent.type.schema.topNodeType.contentMatch.matchType(node.type)) return null;
  const other = parent.firstChild?.type;
  if (other && parent.canReplaceWith(at, at, other) && other.validContent(node.content))
    if (!parent.type.schema.topNodeType.contentMatch.matchType(other))
      return other.create({ id: idOf(node) }, node.content);
  return isFree && node.childCount > 0 && parent.canReplace(at, at, node.content)
    ? node.content
    : null;
}

/** The letters of a line, with one sign for each thing in it, so that places can be counted. */
export const wordsOf = (line: ProseNode | undefined): string =>
  line?.textBetween(0, line.content.size, undefined, "\ufffc") ?? "";

/** Does this line say everything the other one says, in the same order? */
export function hasAllOf(line: ProseNode, other: ProseNode): boolean {
  return isIn(wordsOf(other), wordsOf(line));
}

/** Are all of these letters in the text, in their order? */
export function isIn(letters: string, text: string): boolean {
  let at = 0;
  for (const letter of letters) {
    at = text.indexOf(letter, at) + 1;
    if (at === 0) return false;
  }
  return true;
}

/** Where one piece was written into this text to make `more` of it, or -1. */
function placeOfMore(text: string, more: string): number {
  let [start, end] = [0, 0];
  while (start < text.length && text[start] === more[start]) start++;
  while (end < text.length - start && text.at(-1 - end) === more.at(-1 - end)) end++;
  return more.length >= text.length && start + end === text.length ? start : -1;
}

/** Where these pieces stand in a line that says one of `own` and, at one place, some of them. */
export function piecesIn(
  line: string,
  own: readonly string[],
  pieces: readonly string[],
): readonly { readonly from: number; readonly to: number }[] {
  const text = own.find((words) => line.length > words.length && placeOfMore(words, line) >= 0);
  if (text === undefined) return [];
  const out: { from: number; to: number }[] = [];
  const here = Array.from({ length: line.length }, (_, i) => i); // the letters that are left
  for (const piece of pieces) {
    const left = here.map((i) => line[i]).join("");
    const more = left.length - text.length;
    const start = placeOfMore(text, left);
    // With letters that repeat, the piece may begin a little before the place where the two texts part.
    let at = left.indexOf(piece, Math.max(0, start - more));
    while (
      at >= 0 &&
      at <= start + more &&
      placeOfMore(text, left.slice(0, at) + left.slice(at + piece.length)) < 0
    )
      at = left.indexOf(piece, at + 1);
    if (piece.length > more || at < 0 || at > start + more) continue;
    for (const i of here.splice(at, piece.length)) {
      const last = out.at(-1);
      if (last?.to === i) last.to = i + 1;
      else out.push({ from: i, to: i + 1 });
    }
  }
  return out;
}
