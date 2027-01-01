import { Fragment, type ProseNode, ReplaceStep, Slice, type Transaction } from "../kernel/index.ts";
import {
  doublesIn,
  highestGone,
  insertOne,
  isWhole,
  placeFor,
  positionsOf,
  prune,
  withTheirColumn,
} from "./blocks-back.ts";
import { follow, linesAt, type Place, touched } from "./follow.ts";
import type { LetterIds } from "./letter-ids.ts";
import { addedRanges, idOf, lettersOf, type Range, removedRanges } from "./ranges.ts";
import type { Sum } from "./steps.ts";

/** Something to do in the page after the undo, at a place in it. */
interface Work {
  readonly at: number;
  /** What was there until here goes. */
  readonly end?: number;
  readonly content?: Fragment | ProseNode;
}

/** Letters in a row of a line before the undo that are missing after it. */
interface Missing {
  readonly place: Place;
  readonly from: number;
  readonly to: number;
}

/** An undo or a redo that has just run, and what is known about it. */
export interface Undone {
  /** The page right before it. */
  readonly before: ProseNode;
  readonly undone: Transaction;
  /** Where a place in the page of `undone` is in the page of `tr`: other plugins may have changed something since. */
  readonly since: (pos: number, side: number) => number;
  readonly ids: LetterIds;
  readonly step: Sum;
}

/**
 * Undo works by place, and with others here a place says little: a new block goes with everything in it, also with what
 * somebody else wrote there since, and a block that moves back is the copy from before. Every letter has a number, so
 * after an undo or a redo each line gets exactly what belongs there: what was on the page right before it, without what
 * this step had written, and with what it had taken away and is not back already. Written into `tr`.
 */
export function wordsBack({ before, undone, since, ids, step }: Undone, tr: Transaction): void {
  const { old, now } = touched(undone);
  const was = linesAt(before, old);
  const is = linesAt(undone.doc, now);
  const known = new Map<number, { readonly place: Place; readonly i: number }>();
  for (const place of was) ids.of(place.node).forEach((id, i) => void known.set(id, { place, i }));
  const isStale = (id: number): boolean => !known.has(id) && !step.took.has(id);

  const added = addedRanges(undone.mapping);
  const isWritten = (at: number): boolean => added.some((r) => at >= r.from && at < r.to);
  // Every letter is there once: where it is without this undo, or else at the first place the undo wrote it.
  const alive = new Set<number>();
  const inIt = new Set(is.map(({ start }) => start));
  undone.doc.descendants((node, pos) => {
    if (!node.isTextblock || !ids.has(node)) return true;
    ids.of(node).forEach((id, i) => {
      if (!inIt.has(pos + 1) || !isWritten(pos + 1 + i)) alive.add(id);
    });
    return false;
  });

  // Whole blocks: there twice, or not to be there at all.
  const old_ = positionsOf(before, () => false);
  const drops = doublesIn(undone.doc, added, (id, node) => {
    if (old_.has(id) || step.removed.has(id)) return false;
    const letters = lettersUnder(node, ids);
    return letters.length > 0 && letters.every((letter) => isStale(letter) || alive.has(letter));
  });
  const isDropped = (pos: number): boolean => drops.some((d) => pos >= d.from && pos < d.to);
  const lines = is.filter(({ start }) => !isDropped(start - 1) && !isDropped(start));
  const where = new Map<number, { readonly place: Place; readonly i: number }>();
  for (const place of lines)
    ids.of(place.node).forEach((id, i) => {
      if (where.has(id) || (alive.has(id) && isWritten(place.start + i))) return;
      where.set(id, { place, i });
    });

  const missing = was.flatMap((place) =>
    missingIn(
      place,
      ids.of(place.node),
      (id) => !where.has(id) && !alive.has(id) && !step.wrote.has(id),
    ),
  );
  const places = positionsOf(undone.doc, isDropped);
  const into = new Map<Place, { readonly at: number; readonly what: Missing }[]>();
  const homeless: Missing[] = [];
  for (const what of missing) {
    const spot = beside(what, ids.of(what.place.node), where) ?? inOwnLine(what, lines);
    if (spot) into.set(spot.place, [...(into.get(spot.place) ?? []), { at: spot.at, what }]);
    else homeless.push(what);
  }
  const wanted = lines.flatMap((place) => {
    const words = wordsOf(place, into.get(place) ?? [], ids, { known, where, isStale, step });
    return words ? [{ place, ...words }] : [];
  });
  const work: Work[] = [
    ...drops.map(({ from, to }) => ({ at: from, end: to })),
    ...wanted.flatMap(({ place, content, numbers }) =>
      content.eq(place.node.content) ? [] : changes(place, ids.of(place.node), content, numbers),
    ),
    ...blocksBack(before, undone, homeless, places, (id) => step.made.has(id)),
  ];
  write(tr, since, work);
  // Which letter is which was worked out above. To compare the words again could take one for another that looks alike.
  for (const { place, content, numbers } of wanted) {
    const node = tr.doc.nodeAt(tr.mapping.map(since(place.start - 1, 1), 1));
    if (node?.isTextblock && node.content.eq(content)) ids.name(node, numbers);
  }
  if (!tr.docChanged) return;
  const back = missing.map(({ place, from, to }) => ({
    line: place.line,
    text: place.node.textBetween(0, place.node.content.size, undefined, "\ufffc"),
    ids: ids.of(place.node).map((id, i) => (i >= from && i < to ? id : null)),
  }));
  follow(ids, tr, back, true);
}

const lettersUnder = (node: ProseNode, ids: LetterIds): readonly number[] => {
  if (node.isTextblock) return ids.of(node);
  const out: number[] = [];
  node.descendants((child) => {
    if (child.isTextblock) out.push(...ids.of(child));
    return !child.isTextblock;
  });
  return out;
};

function missingIn(
  place: Place,
  own: readonly number[],
  isMissing: (id: number) => boolean,
): readonly Missing[] {
  const out: { place: Place; from: number; to: number }[] = [];
  own.forEach((id, i) => {
    if (!isMissing(id)) return;
    const last = out.at(-1);
    if (last?.to === i) last.to++;
    else out.push({ place, from: i, to: i + 1 });
  });
  return out;
}

/** Behind the letter it stood behind, or else before the one that followed it. */
function beside(
  { from, to }: Missing,
  own: readonly number[],
  where: ReadonlyMap<number, { readonly place: Place; readonly i: number }>,
): { readonly place: Place; readonly at: number } | null {
  for (let i = from - 1; i >= 0; i--) {
    const found = where.get(own[i] ?? Number.NaN);
    if (found) return { place: found.place, at: found.i + 1 };
  }
  for (let i = to; i < own.length; i++) {
    const found = where.get(own[i] ?? Number.NaN);
    if (found) return { place: found.place, at: found.i };
  }
  return null;
}

function inOwnLine(
  { place }: Missing,
  lines: readonly Place[],
): { readonly place: Place; readonly at: number } | null {
  const own = place.line === null ? undefined : lines.find(({ line }) => line === place.line);
  return own ? { place: own, at: 0 } : null;
}

/** What belongs in this line, with the number of each letter; `null` when it cannot stand there. */
function wordsOf(
  place: Place,
  into: readonly { readonly at: number; readonly what: Missing }[],
  ids: LetterIds,
  {
    known,
    where,
    isStale,
    step,
  }: {
    readonly known: ReadonlyMap<number, { readonly place: Place; readonly i: number }>;
    readonly where: ReadonlyMap<number, { readonly place: Place; readonly i: number }>;
    readonly isStale: (id: number) => boolean;
    readonly step: Sum;
  },
): { readonly content: Fragment; readonly numbers: readonly number[] } | null {
  const numbers: number[] = [];
  const parts: { from: ProseNode; start: number; end: number }[] = [];
  const add = (from: ProseNode, i: number): void => {
    const last = parts.at(-1);
    if (last && last.from === from && last.end === i) last.end++;
    else parts.push({ from, start: i, end: i + 1 });
  };
  const { node } = place;
  const own = ids.of(node);
  for (let i = 0; i <= own.length; i++) {
    for (const { at, what } of into)
      if (at === i)
        for (let j = what.from; j < what.to; j++) {
          add(what.place.node, j);
          numbers.push(ids.of(what.place.node)[j] ?? ids.fresh());
        }
    const id = own[i];
    const stands = id === undefined ? undefined : where.get(id);
    if (id === undefined || isStale(id) || stands?.place !== place || stands.i !== i) continue;
    // A letter that was there looks as it did, unless this step was about its look.
    const was = step.marked.has(id) ? undefined : known.get(id);
    if (was) add(was.place.node, was.i);
    else add(node, i);
    numbers.push(id);
  }
  const content = parts.reduce(
    (all, { from, start, end }) => all.append(from.content.cut(start, end)),
    Fragment.empty,
  );
  return node.type.validContent(content) ? { content, numbers } : null;
}

/**
 * What goes, what comes and what only looks different, each by itself. A letter that stays is not written again:
 * somebody's caret is behind it, or they write beside it right now.
 */
function changes(
  { node, start }: Place,
  own: readonly number[],
  content: Fragment,
  numbers: readonly number[],
): readonly Work[] {
  const out: Work[] = [];
  const line = node.type.create(null, content);
  const [is, wanted] = [node, line].map((one) => lettersOf(one, 0, one.content.size));
  const places = new Map(own.map((id, i) => [id, i]));
  /** How far both are done, and since where the letters that stay look different. */
  let [a, b] = [0, 0];
  let look = 0;
  const looked = (): void => {
    if (look > 0)
      out.push({ at: start + a - look, end: start + a, content: content.cut(b - look, b) });
    look = 0;
  };
  const upTo = (i: number, j: number): void => {
    if (i === a && j === b) return;
    looked();
    out.push({ at: start + a, end: start + i, content: content.cut(b, j) });
    [a, b] = [i, j];
  };
  numbers.forEach((id, j) => {
    const i = places.get(id) ?? -1;
    if (i < a || is?.[i] !== wanted?.[j]) return;
    const [old, next] = [node.nodeAt(i), line.nodeAt(j)];
    if (!old || !next || (!old.isText && !old.mark(next.marks).eq(next))) return;
    upTo(i, j);
    const isSame = old.mark(next.marks).eq(old);
    if (isSame) looked();
    [a, b] = [i + 1, j + 1];
    if (!isSame) look++;
  });
  looked();
  upTo(own.length, numbers.length);
  return out;
}

/** What has no line to go to comes back with the block it was in, or stands where it was. */
function blocksBack(
  before: ProseNode,
  undone: Transaction,
  homeless: readonly Missing[],
  places: ReadonlyMap<string, number>,
  isMine: (id: string) => boolean,
): readonly Work[] {
  const removed = removedRanges(undone.mapping);
  const isGone = (from: number, to: number): boolean =>
    removed.some((r) => r.from <= from && r.to >= to);
  const lost: Range[] = homeless.map(({ place: { start }, from, to }) => ({
    from: start + from,
    to: start + to,
  }));
  for (const { from, to } of removed)
    before.nodesBetween(from, Math.min(to, before.content.size), (node, pos) => {
      const id = idOf(node);
      const end = pos + node.nodeSize;
      if (isWhole(node) && id !== null && isGone(pos, end) && !places.has(id) && !isMine(id))
        lost.push({ from: pos, to: end });
      return !node.isTextblock;
    });
  const out: Work[] = [];
  const whole = new Map<number, ProseNode>();
  for (const range of lost) {
    const $at = before.resolve(range.from);
    const top = highestGone($at, [range], isGone, places);
    if (top) whole.set(top.pos, top.node);
    else if ($at.parent.isTextblock)
      out.push({
        at: undone.mapping.map(range.from, -1),
        content: $at.parent.content.cut($at.parentOffset, $at.parentOffset + range.to - range.from),
      });
  }
  const taken = { after: undone.doc, mapping: undone.mapping };
  for (const [pos, node] of withTheirColumn(before, whole, isGone)) {
    const left = prune(node, pos, lost, places);
    if (left) out.push({ at: placeFor(taken, before.resolve(pos), node, places), content: left });
  }
  return out;
}

const plain = (content: Fragment): Fragment =>
  Fragment.fromArray(content.content.map((node) => node.mark([])));

/**
 * The same letters that only looked different get their look back, and stay the letters they are. Taken out and written
 * again, a redo would put them behind what somebody wrote after them meanwhile. Is that all there was to do?
 */
function lookBack(tr: Transaction, from: number, to: number, content: Fragment): boolean {
  const { parent, parentOffset: start } = tr.doc.resolve(from);
  if (to - from !== content.size || start + content.size > parent.content.size) return false;
  const old = parent.content.cut(start, start + content.size);
  if (!parent.isTextblock || !plain(old).eq(plain(content))) return false;
  content.forEach((node, offset) => {
    const [at, end] = [from + offset, from + offset + node.nodeSize];
    tr.doc.nodesBetween(at, end, ({ isInline, marks }) => {
      if (isInline)
        for (const mark of marks) if (!mark.isInSet(node.marks)) tr.removeMark(at, end, mark);
    });
    for (const mark of node.marks) tr.addMark(at, end, mark);
  });
  return true;
}

/** From the end, so that earlier places stay valid. At one place what goes, goes first, and the first stands first. */
function write(
  tr: Transaction,
  since: (pos: number, side: number) => number,
  work: readonly Work[],
): void {
  const order = work
    .map((one, i) => ({ one, i: one.content ? i : Number.MAX_SAFE_INTEGER - i }))
    .sort((a, b) => b.one.at - a.one.at || b.i - a.i);
  for (const { one } of order) {
    const { at, end, content } = one;
    if (end === undefined) {
      if (content) insertOne(tr, since(at, -1), content);
    } else if (content instanceof Fragment && content.size > 0) {
      const from = since(at, 1);
      const to = Math.max(from, since(end, -1));
      if (lookBack(tr, from, to, content)) continue;
      tr.delete(from, to);
      // (`true` says to the others that these words were here before: `follow`. Where they do not fit as they are, in a
      // line that takes no formats by now, the engine makes them fit.)
      const back = new ReplaceStep(from, from, new Slice(content, 0, 0), true);
      if (tr.maybeStep(back).failed) tr.replaceWith(from, from, content);
    } else {
      const from = since(at, 1);
      tr.delete(from, Math.max(from, since(end, -1))); // (backwards it would write the page a second time)
    }
  }
}
