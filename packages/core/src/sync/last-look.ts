import { Fragment, Mapping, type ProseNode, type Transaction } from "../kernel/index.ts";
import { insertOne, isWhole, positionsOf } from "./blocks-back.ts";
import { follow, type Letters, linesAt, type Place } from "./follow.ts";
import type { LetterIds } from "./letter-ids.ts";
import { inRuns, type Run } from "./letters.ts";
import { addedRanges, idOf, lettersOf, linesOf, type Range, removedRanges } from "./ranges.ts";
import type { Undone } from "./words-back.ts";

/**
 * The last look after an undo or a redo: is every letter and every picture that was on the page right before it, and
 * that this step had not written itself, still there? What is not goes back beside the letter it stood beside, or into
 * its own line, or into a line of its own where it was. `wordsBack` has done all this already, so there should never be
 * anything to do: this one looks only at the two pages and trusts nothing that was worked out before. In doubt a word is
 * in another place and not gone. Written into `tr`; gives back how many letters and blocks it put back.
 */
export function lastLook(
  { before, ids, step }: Pick<Undone, "before" | "ids" | "step">,
  /** The undo, and what other plugins added to it. */
  trs: readonly Transaction[],
  tr: Transaction,
): number {
  const all = new Mapping([...trs.flatMap((one) => one.mapping.maps), ...tr.mapping.maps]);
  const removed = removedRanges(all);
  if (removed.length === 0) return 0;
  const added = addedRanges(all);
  const first = tr.steps.length;
  // (From here on `all` leads to the page as it is after everything that was put back.)
  const now = (pos: number): number => tr.mapping.slice(first).map(all.map(pos, -1), -1);

  const blocks = blocksGone(before, removed, tr.doc, step.made);
  const inBlocks = (pos: number): boolean => blocks.some((b) => pos >= b.from && pos < b.to);
  const lines = linesAt(before, removed).flatMap((place) => {
    if (inBlocks(place.start - 1)) return [];
    const isGone = (at: number): boolean => removed.some((r) => at >= r.from && at < r.to);
    const numbers = ids.of(place.node);
    const gone = numbers.filter((id, i) => isGone(place.start + i) && !step.wrote.has(id));
    return gone.length > 0 ? [{ place, numbers, gone }] : [];
  });
  const wanted = new Set(lines.flatMap(({ gone }) => gone));
  for (const { node } of linesAt(tr.doc, added)) for (const id of ids.of(node)) wanted.delete(id);
  // Only when something is missing: it may be there a second time, in a line that nobody touched.
  if (wanted.size > 0)
    eachLine(tr.doc, ids, (node) => ids.of(node).forEach((id) => void wanted.delete(id)));
  if (wanted.size === 0 && blocks.length === 0) return 0;

  const where = new Map<number, number>();
  eachLine(tr.doc, ids, (node, start) =>
    ids.of(node).forEach((id, i) => {
      if (!where.has(id)) where.set(id, start + i);
    }),
  );
  const own = linesOf(tr.doc);
  const taken = positionsOf(tr.doc, () => false);
  const back: Letters[] = [];
  const here = (at: number): number => tr.mapping.slice(first).map(at, -1);
  const putBlock = (from: number): void => {
    const node = before.nodeAt(from);
    if (node) insertOne(tr, now(from), node);
  };
  const putWords = ({ node, start, line }: Place, numbers: readonly number[]): void => {
    const runs = inRuns(numbers.flatMap((id, i) => (wanted.has(id) ? [i] : [])));
    if (runs.length === 0) return;
    back.push({
      line,
      text: lettersOf(node, 0, node.content.size),
      ids: numbers.map((id) => (wanted.has(id) ? id : null)),
    });
    let homeless = Fragment.empty;
    for (const run of runs.toReversed()) {
      const at = beside(run, numbers, where) ?? own.get(line ?? "")?.start;
      const words = node.content.cut(run.from, run.to);
      if (at !== undefined && fits(tr, here(at), words)) tr.insert(here(at), words);
      else homeless = words.append(homeless);
    }
    if (homeless.size > 0) insertOne(tr, now(start), lineOf(before, node, homeless, taken));
  };
  // From the end, so that what stood first comes to stand first.
  const work = [
    ...blocks.map(({ from }) => ({ at: from, put: () => putBlock(from) })),
    ...lines.map(({ place, numbers }) => ({
      at: place.start,
      put: () => putWords(place, numbers),
    })),
  ];
  for (const { put } of work.sort((a, b) => b.at - a.at)) put();
  const count = wanted.size + blocks.length;
  follow(ids, tr, back, true);
  return count;
}

/** Every line whose letters have numbers. (One without was never touched.) */
function eachLine(
  doc: ProseNode,
  ids: LetterIds,
  each: (node: ProseNode, start: number) => void,
): void {
  doc.descendants((node, pos) => {
    if (node.isTextblock && ids.has(node)) each(node, pos + 1);
    return !node.isTextblock;
  });
}

/** Pictures and the like that went as a whole and are nowhere on the page now. */
function blocksGone(
  before: ProseNode,
  removed: readonly Range[],
  page: ProseNode,
  made: ReadonlySet<string>,
): readonly Range[] {
  const out = new Map<number, Range>();
  for (const { from, to } of removed)
    before.nodesBetween(from, Math.min(to, before.content.size), (node, pos) => {
      const id = idOf(node);
      const end = pos + node.nodeSize;
      if (isWhole(node) && id !== null && from <= pos && to >= end && !made.has(id))
        out.set(pos, { from: pos, to: end });
      return !node.isTextblock;
    });
  if (out.size === 0) return [];
  const places = positionsOf(page, () => false);
  return [...out.values()]
    .filter(({ from }) => !places.has(idOf(before.nodeAt(from) as ProseNode) ?? "")) // as-ok: found just now
    .sort((a, b) => a.from - b.from);
}

/** Behind the letter it stood behind, or else before the one that followed it. */
export function beside(
  { from, to }: Run,
  numbers: readonly number[],
  where: ReadonlyMap<number, number>,
): number | undefined {
  for (let i = from - 1; i >= 0; i--) {
    const at = where.get(numbers[i] ?? Number.NaN);
    if (at !== undefined) return at + 1;
  }
  for (let i = to; i < numbers.length; i++) {
    const at = where.get(numbers[i] ?? Number.NaN);
    if (at !== undefined) return at;
  }
  return undefined;
}

/** May these words stand in the line at this place? */
export function fits(tr: Transaction, at: number, words: Fragment): boolean {
  const { parent } = tr.doc.resolve(at);
  return parent.isTextblock && parent.type.validContent(parent.content.append(words));
}

/** A line with these words: as the one they were in, unless that one can only stand in a block of its kind. */
export function lineOf(
  page: ProseNode,
  node: ProseNode,
  words: Fragment,
  taken: ReadonlyMap<string, number>,
): ProseNode {
  const plain = page.type.contentMatch.defaultType;
  const isOwn = node.type.spec.isolating !== true && page.type.contentMatch.matchType(node.type);
  const id = taken.has(idOf(node) ?? "") ? null : idOf(node);
  if (isOwn) return node.type.create({ ...node.attrs, id }, words, node.marks);
  return plain?.isTextblock ? plain.create({ id }, words) : node.copy(words);
}
