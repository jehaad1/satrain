import { leafText } from "../io/text.ts";
import {
  type EditorState,
  type ProseNode,
  type Selection,
  TextSelection,
  type Transaction,
} from "../kernel/index.ts";
import { idOf } from "./merge-line.ts";
import { isIn, wordsOf } from "./place-again.ts";

/** The selection in one line, so it can follow that line when it is written again. */
export interface Caret {
  readonly id: string;
  readonly line: ProseNode;
  readonly anchor: number;
  readonly head: number;
}

/** Where the selection is, `null` when it is in more than one line. */
export function caretIn(state: EditorState): Caret | null {
  const { $from, $to, anchor, head } = state.selection;
  const line = $from.parent;
  const id = $from.sameParent($to) ? idOf(line) : null;
  return id ? { id, line, anchor: anchor - $from.start(), head: head - $from.start() } : null;
}

interface Place {
  readonly at: number;
  /** All before it or all behind it is as it was. Elsewhere it is beside its letter, or no more than near. */
  readonly isSame: boolean;
  /** So many letters around it are the same. */
  readonly like: number;
}

/** So many letters on each side of a place say which one it is. */
const CONTEXT = 32;
/** The letter it holds on to counts more than all the others. */
const HELD = 2 * CONTEXT + 1;
/** So many are enough inside a piece that was replaced; with less it goes to the edge. */
const KNOWN = 3;

/** How many letters in a row are the same, going one way from a place in each. */
function alike(a: string, i: number, b: string, j: number, way: -1 | 1): number {
  const first = way < 0 ? -1 : 0;
  let n = 0;
  while (n < CONTEXT) {
    const letter = a[i + first + n * way];
    if (letter === undefined || letter !== b[j + first + n * way]) break;
    n++;
  }
  return n;
}

/** The same words in capitals are the same words. */
const folded = (words: string): string =>
  words.replace(/\p{Lu}/gu, (letter) => {
    const small = letter.toLowerCase();
    return small.length === letter.length ? small : letter;
  });

/** The place in the words `is` that `at` had in the words `was`. The start of a selection holds on to what is in it. */
function placeIn(before: string, at: number, after: string, isStart = false): Place {
  const [was, is] = [folded(before), folded(after)];
  const most = Math.min(was.length, is.length);
  let head = 0;
  while (head < most && was[head] === is[head]) head++;
  if (at <= head) return { at, isSame: true, like: head };
  let tail = 0;
  while (tail < most - head && was.at(-1 - tail) === is.at(-1 - tail)) tail++;
  const behind = was.length - at;
  if (behind <= tail) return { at: is.length - behind, isSame: true, like: tail };
  // Between the letters that both begin and end with: where the most letters around it are the same.
  let best = { at: Math.min(at, is.length - tail), like: 0 };
  for (let i = head; i <= is.length - tail; i++) {
    const [before, next] = [alike(was, at, is, i, -1), alike(was, at, is, i, 1)];
    const isHeld = (isStart ? next : before) > 0;
    const like = before + next + (isHeld ? HELD : 0);
    const isNearer = like === best.like && Math.abs(i - at) < Math.abs(best.at - at);
    if (like > best.like || (like > 0 && isNearer)) best = { at: i, like };
  }
  return { at: best.at, isSame: false, like: best.like % HELD };
}

const placeInLine = ({ line, anchor, head }: Caret, offset: number, now: ProseNode): Place => {
  // A thing that has no place in the line now is there with its words.
  const said = (to: number): string =>
    line.textBetween(0, to, undefined, (leaf) =>
      now.type.contentMatch.matchType(leaf.type) ? "\ufffc" : leafText(leaf),
    );
  return placeIn(
    said(line.content.size),
    said(offset).length,
    wordsOf(now),
    offset < Math.max(anchor, head),
  );
};

/** Is it still beside a letter that it was beside? */
function isBeside(was: ProseNode, at: number, is: ProseNode, now: number): boolean {
  const [a, b] = [wordsOf(was), wordsOf(is)];
  return (at > 0 && a[at - 1] === b[now - 1]) || (at < a.length && a[at] === b[now]);
}

/**
 * Where a place is after a change. In a word that was replaced it stays beside what both words begin or end with. A
 * caret goes to letters that look the same too; the end of a range does not, or it could take in what nobody selected.
 */
export function placeAfter(
  doc: ProseNode,
  tr: Transaction,
  pos: number,
  side: -1 | 1,
  isRange: boolean,
): number {
  const { mapping } = tr;
  const { pos: to, deletedAcross } = mapping.mapResult(pos, side);
  const $was = doc.resolve(pos);
  const [low, high] = [mapping.map(pos, -1), mapping.map(pos, 1)];
  if (!deletedAcross || low === high || !$was.parent.isTextblock) return to;
  if (!tr.doc.resolve(low).sameParent(tr.doc.resolve(high))) return to;
  const isGone = (at: number): boolean => mapping.mapResult(at).deletedAcross;
  let [from, end] = [pos, pos];
  while (from > $was.start() && isGone(from)) from--;
  while (end < $was.end() && isGone(end)) end++;
  const said = (node: ProseNode, a: number, b: number): string =>
    node.textBetween(a, b, undefined, "\ufffc");
  const place = placeIn(said(doc, from, end), pos - from, said(tr.doc, low, high), side > 0);
  return place.isSame || (!isRange && place.like >= KNOWN) ? low + place.at : to;
}

/** The words that are selected in this line. */
const chosen = ({ line, anchor, head }: Caret): string =>
  folded(line.textBetween(Math.min(anchor, head), Math.max(anchor, head), undefined, "\ufffc"));

/** The same selection in the line as it is now. A range that would take in what nobody selected is only a caret. */
function select(doc: ProseNode, to: Found, was: Caret): Selection {
  const anchor = placeInLine(was, was.anchor, to.node);
  const head = placeInLine(was, was.head, to.node);
  const isTurned = (anchor.at - head.at) * (was.anchor - was.head) < 0;
  const now = { ...was, line: to.node, anchor: anchor.at, head: head.at };
  const isIt = !isTurned && ((anchor.isSame && head.isSame) || isIn(chosen(now), chosen(was)));
  return TextSelection.create(doc, to.start + (isIt ? anchor.at : head.at), to.start + head.at);
}

interface Found {
  readonly node: ProseNode;
  readonly start: number;
}

/**
 * The selection in a line that came in from outside, in the repaired document `doc`: where it is in `state`, when it
 * is still beside its letters there, or else where the words of the line say. `null` when it can stay where it is.
 * Where the repair wrote my own words again (`isMine`), `state` did not have them: only the words can say it.
 */
export function caretAfter(
  caret: Caret,
  state: EditorState,
  doc: ProseNode,
  { isRewritten, isMine }: { readonly isRewritten: boolean; readonly isMine: boolean },
): Selection | null {
  const find = (id: string | null): Found | null => {
    let found: Found | null = null;
    doc.descendants((node, pos) => {
      if (!found && id && idOf(node) === id) found = { node, start: pos + 1 };
      return !found;
    });
    return found;
  };
  const went = caretIn(state);
  const to = went && find(went.id);
  if (
    !(isRewritten && isMine) &&
    went &&
    to?.node.isTextblock &&
    isBeside(caret.line, caret.anchor, went.line, went.anchor) &&
    isBeside(caret.line, caret.head, went.line, went.head)
  ) {
    return isRewritten ? select(doc, to, went) : null;
  }
  const line = find(caret.id);
  if (!line?.node.isTextblock) return null;
  const isSure = [caret.anchor, caret.head].every((at) => placeInLine(caret, at, line.node).isSame);
  return isRewritten || isSure ? select(doc, line, caret) : null;
}
