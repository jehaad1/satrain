import { leafText } from "../io/text.ts";
import {
  Fragment,
  type ProseNode,
  type ResolvedPos,
  type Step,
  type Transaction,
  Transform,
} from "../kernel/index.ts";
import { afterSteps } from "./after-steps.ts";
import { insertOne } from "./blocks-back.ts";
import { follow, type Letters, type Place } from "./follow.ts";
import { beside, fits, lineOf } from "./last-look.ts";
import { createLetterIds, type LetterIds } from "./letter-ids.ts";
import { inRuns } from "./letters.ts";
import { lettersOf, lineId, linesOf } from "./ranges.ts";
import { nameRebased } from "./rebased.ts";
import { type Looks, looksLost, looksOf } from "./same-look.ts";
import { applyShared } from "./shared-doc.ts";

/** What a rebase started from: the last page the server confirmed, and what each side did to it. */
export interface Rebase {
  readonly base: ProseNode;
  readonly mine: readonly Step[];
  readonly theirs: readonly Step[];
  /** The change that took mine back, brought theirs in and put mine on top. */
  readonly way: Transaction;
}

/** So many letters written in a line that somebody deleted bring it back (as in `restoreLostEdits`). */
const WORTH_KEEPING = 12;

/** Every line of a page that is not one of these. */
function linesBut(doc: ProseNode, known: ReadonlySet<ProseNode>): readonly Place[] {
  const out: Place[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (!known.has(node)) out.push({ node, start: pos + 1, line: lineId(doc.resolve(pos + 1)) });
    return false;
  });
  return out;
}

/** The lines that all of these pages have, and have once. Nothing happened to them. */
function sameIn(docs: readonly ProseNode[]): ReadonlySet<ProseNode> {
  const count = new Map<ProseNode, number>();
  for (const doc of docs) {
    const seen = new Set<ProseNode>();
    doc.descendants((node) => {
      if (!node.isTextblock) return true;
      count.set(node, seen.has(node) ? Number.NaN : (count.get(node) ?? 0) + 1);
      seen.add(node);
      return false;
    });
  }
  return new Set([...count].flatMap(([node, n]) => (n === docs.length ? [node] : [])));
}

interface Side {
  readonly lines: readonly Place[];
  readonly letters: ReadonlySet<number>;
  /** Is this line there? */
  has(line: string | null): boolean;
}

/** This line, with the item (and the list) that hold nothing else. `null`: it cannot go from there. */
function withItsHolder($at: ResolvedPos): { readonly from: number; readonly to: number } | null {
  for (let depth = $at.depth; depth > 0; depth--) {
    const around = $at.node(depth - 1);
    if (around.canReplace($at.index(depth - 1), $at.index(depth - 1) + 1))
      return { from: $at.before(depth), to: $at.after(depth) };
    if (around.childCount > 1 || around.type.spec.isolating) return null;
  }
  return null;
}

/** For each letter: is the next old one before it, or behind it, still there on the other side? */
function besideKept(
  own: readonly number[],
  base: ReadonlySet<number>,
  there: ReadonlySet<number>,
): readonly boolean[] {
  const out = own.map(() => false);
  const places = own.map((_, i) => i);
  for (const way of [places, places.toReversed()]) {
    let isKept = false;
    for (const i of way) {
      const id = own[i] ?? Number.NaN;
      if (base.has(id)) isKept = there.has(id);
      else if (isKept) out[i] = true;
    }
  }
  return out;
}

/** The letters of this side that have to be on the page after both. */
function wantedOf(ids: LetterIds, base: ReadonlySet<number>, side: Side, other: Side): Set<number> {
  const out = new Set<number>();
  for (const { node } of side.lines) {
    const own = ids.of(node);
    const old = own.filter((id) => base.has(id));
    const wrote = own.length - old.length;
    // The other one deleted the line for good: a word or two go with it.
    if (old.length > 0 && wrote < WORTH_KEEPING && !old.some((id) => other.letters.has(id)))
      continue;
    // Written inside of words that the other one erased meanwhile: it goes with them.
    const held = besideKept(own, base, other.letters);
    own.forEach((id, i) => {
      if (base.has(id) ? other.letters.has(id) : old.length === 0 || held[i]) out.add(id);
    });
  }
  return out;
}

/** Letters that this side took out of a line, when it did not delete the whole line. */
function erasedBy(ids: LetterIds, base: Side, side: Side): readonly number[] {
  return base.lines.flatMap(({ node }) => {
    const gone = ids.of(node).filter((id) => !side.letters.has(id));
    return gone.length < node.content.size ? gone : [];
  });
}

/**
 * The last look after a rebase (`restoreLostEdits` has compared the blocks): what either side wrote, and what both still
 * have, is on the page once. Every letter of the page that the server confirmed last gets a number, and both sides are
 * followed from there. So it is known which letters have to be on the page, whatever became of the lines they were in:
 * one that is missing goes back beside the letter it stood beside, and a second copy goes. Written into `tr`.
 */
export function eachOnce({ base, mine, theirs, way }: Rebase, tr: Transaction): void {
  const ids = createLetterIds();
  const [m, t] = [afterSteps(ids, base, mine), afterSteps(ids, base, theirs)];
  if (!m || !t) return;
  const page = tr.doc;
  const same = sameIn([base, m, t, page]);
  const sideOf = (doc: ProseNode): Side => {
    const lines = linesBut(doc, same);
    const names = linesOf(doc);
    return {
      lines,
      letters: new Set(lines.flatMap(({ node }) => ids.of(node))),
      has: (line) => line !== null && names.has(line),
    };
  };
  const [was, my, their] = [sideOf(base), sideOf(m), sideOf(t)];
  const wanted = new Set([
    ...wantedOf(ids, was.letters, my, their),
    ...wantedOf(ids, was.letters, their, my),
  ]);

  // The page after the rebase, and then what was repaired on it: nothing of that is new.
  nameRebased(ids, { way, top: mine.length + theirs.length, mine, my: m, their: t, same });
  const there = new Set(linesBut(way.doc, same).flatMap(({ node }) => ids.of(node)));
  const spelled = spelledOut(ids, linesBut(way.doc, same), linesBut(page, same));
  const last = applyShared(new Transform(way.doc) as unknown as Transaction, page.content.content); // as-ok: see above
  if (!last.doc.eq(page)) return;
  const back: readonly Letters[] = [...my.lines, ...their.lines].map(({ node, line }) => ({
    line,
    text: lettersOf(node, 0, node.content.size),
    ids: ids.of(node).map((id) => (there.has(id) ? null : id)),
  }));
  follow(ids, last, back, true);
  // (The line that stays of two equal ones may be the other one here than on the page: nothing happened to it either.)
  const rows = linesBut(last.doc, same).filter(
    ({ start }) => !same.has(page.resolve(start).parent),
  );

  const erased = new Set([...erasedBy(ids, was, my), ...erasedBy(ids, was, their)]);
  const known = (id: number): boolean => my.letters.has(id) || their.letters.has(id);
  const here = new Map<number, number>();
  /** What stands on the page and has no reason to: a second copy, or a letter that one of the two took away. */
  const spare: Spare[] = [];
  for (const { node, start } of rows) {
    const text = lettersOf(node, 0, node.content.size);
    ids.of(node).forEach((id, i) => {
      const thing = spelled.get(id);
      if (thing !== undefined && wanted.has(thing)) return;
      const isFirst = known(id) && !here.has(id);
      if (isFirst) here.set(id, start + i);
      const goes = !isFirst || (erased.has(id) && !there.has(id));
      if (!isFirst || !wanted.has(id)) spare.push({ at: start + i, letter: text[i] ?? "", goes });
    });
  }
  const things = new Set(spelled.values());
  const lost = new Set([...wanted].filter((id) => !here.has(id) && !things.has(id)));
  for (const { node } of [...my.lines, ...their.lines]) findAgain(node, ids.of(node), lost, spare);

  const write = writer(tr);
  // (Before anything else is written: a format moves nothing.)
  const looks = [was, my, their].map(({ lines }) => looksOf(ids, lines)) as [Looks, Looks, Looks]; // as-ok: three
  for (const { from, to, mark, isOn } of looksLost(ids, rows, looks))
    if (isOn) tr.addMark(from, to, mark);
    else tr.removeMark(from, to, mark);
  const has = (line: string | null): boolean => my.has(line) && their.has(line);
  takeCopies(
    write,
    spare.filter(({ goes }) => goes),
    has,
  );
  putBack(write, ids, [my, their], { lost, here, lines: linesOf(last.doc) });
}

/**
 * A line that became code says its mentions and formulas in words. When it says just what it said before, each letter is
 * known by its place: a mention of "x" with an "x" behind it could be either one. Gives the thing of each letter of one.
 */
function spelledOut(
  ids: LetterIds,
  before: readonly Place[],
  now: readonly Place[],
): ReadonlyMap<number, number> {
  const out = new Map<number, number>();
  const old = new Map(before.map(({ line, node }) => [line, node]));
  for (const { line, node } of now) {
    const was = old.get(line);
    if (!was || !node.type.spec.code || ids.has(node)) continue;
    if (was.textBetween(0, was.content.size, "", leafText) !== node.textContent) continue;
    const own = ids.of(was);
    const numbers: number[] = [];
    was.forEach((child, at) => {
      if (child.isText) numbers.push(...own.slice(at, at + child.nodeSize));
      else
        for (const _ of leafText(child).split("")) {
          const number = ids.fresh();
          numbers.push(number);
          out.set(number, own[at] ?? number);
        }
    });
    ids.name(node, numbers);
  }
  return out;
}

/** Writes into a change by the places of the page it began with. */
interface Writer {
  readonly tr: Transaction;
  readonly page: ProseNode;
  /** Where this place is by now. */
  now(pos: number, side?: -1 | 1): number;
}
function writer(tr: Transaction): Writer {
  const first = tr.steps.length;
  return { tr, page: tr.doc, now: (pos, side = -1) => tr.mapping.slice(first).map(pos, side) };
}

/** Second copies go. `has`: do both sides have this line? */
function takeCopies(
  { tr, page, now }: Writer,
  copies: readonly Spare[],
  has: (line: string | null) => boolean,
): void {
  for (const { from, to } of rowsOf(copies).toReversed()) {
    const $from = page.resolve(from);
    const isAll = from === $from.start() && to === $from.end();
    // A line that was there twice, or that one of the two took away: nothing is left of it.
    const block = isAll && !has(lineId($from)) ? withItsHolder($from) : null;
    tr.delete(now(block?.from ?? from, 1), now(block?.to ?? to));
  }
}

/** Letters that are missing go beside the letter they stood beside, or into a line of their own. */
function putBack(
  { tr, page, now }: Writer,
  ids: LetterIds,
  sides: readonly Side[],
  {
    lost,
    here,
    lines,
  }: {
    readonly lost: Set<number>;
    readonly here: ReadonlyMap<number, number>;
    readonly lines: ReturnType<typeof linesOf>;
  },
): void {
  const taken = new Map([...lines].map(([id, { start }]) => [id, start]));
  /** Writes what finds a place, and gives back what does not. */
  const intoLines = ({ node, line }: Place): Fragment => {
    const numbers = ids.of(node);
    let homeless = Fragment.empty;
    const missing = numbers.flatMap((id, i) => (lost.has(id) ? [i] : []));
    for (const run of inRuns(missing).toReversed()) {
      for (let i = run.from; i < run.to; i++) lost.delete(numbers[i] ?? Number.NaN);
      const spot = beside(run, numbers, here) ?? lines.get(line ?? "")?.start;
      const words = node.content.cut(run.from, run.to);
      if (spot !== undefined && fits(tr, now(spot), words)) tr.insert(now(spot), words);
      else homeless = words.append(homeless);
    }
    return homeless;
  };
  for (const side of sides)
    for (const [at, place] of side.lines.entries()) {
      const words = intoLines(place);
      if (words.size === 0) continue;
      const before = side.lines.slice(0, at).findLast((one) => lines.has(one.line ?? ""));
      const near = lines.get(before?.line ?? "");
      const end = near ? near.start + near.node.content.size + 1 : 0;
      insertOne(tr, now(end), lineOf(page, place.node, words, taken));
    }
}

/** A letter of the page that may be one of those that are missing, under another number. */
interface Spare {
  readonly at: number;
  readonly letter: string;
  /** A second copy, or erased by one of the two and written again by the repair alone. */
  readonly goes: boolean;
}

/** Spare letters that stand side by side. */
function rowsOf(
  spare: readonly Spare[],
): readonly { readonly text: string; readonly from: number; readonly to: number }[] {
  const out: { text: string; from: number; to: number }[] = [];
  for (const { at, letter } of spare) {
    const last = out.at(-1);
    if (last?.to === at) {
      last.text += letter;
      last.to++;
    } else out.push({ text: letter, from: at, to: at + 1 });
  }
  return out;
}

/** Fewer letters than this that are the same as some others are chance, unless they are all there is. */
const SURE = 3;
/** Of a longer row all of it is looked for, and then pieces of this length at most. */
const LONG = 64;

/**
 * Letters that look alike (the two spaces around a word that went) may have changed their numbers, and a mention is its
 * name in a line that is code by now. What is missing is then there all the same: it is neither put back nor taken out.
 */
function findAgain(
  line: ProseNode,
  numbers: readonly number[],
  lost: Set<number>,
  spare: Spare[],
): void {
  const text = lettersOf(line, 0, line.content.size);
  const use = (words: string): boolean => {
    const row = words && rowsOf(spare).find((one) => one.text.includes(words));
    if (!row) return false;
    const from = row.from + row.text.indexOf(words);
    spare.splice(
      spare.findIndex(({ at }) => at === from),
      words.length,
    );
    return true;
  };
  const find = (from: number, to: number): void => {
    for (let size = to - from; size > 0; size = Math.min(size - 1, LONG)) {
      if (spare.length === 0 || (size < to - from && size < SURE)) return;
      for (let i = from; i + size <= to; i++) {
        const thing = size === 1 && text[i] === "\ufffc" ? line.nodeAt(i) : null;
        if (!use(text.slice(i, i + size)) && !(thing && use(leafText(thing)))) continue;
        for (let k = i; k < i + size; k++) lost.delete(numbers[k] ?? Number.NaN);
        find(from, i);
        find(i + size, to);
        return;
      }
    }
  };
  const missing = numbers.flatMap((id, i) => (lost.has(id) ? [i] : []));
  // (A thing by itself: its name has nothing to do with the letters around it.)
  for (const { from, to } of inRuns(missing))
    for (let i = from, end = from; i < to; i = end) {
      end = i + 1;
      if (text[i] !== "\ufffc") while (end < to && text[end] !== "\ufffc") end++;
      find(i, end);
    }
}
