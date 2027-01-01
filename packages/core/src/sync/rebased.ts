import type { ProseNode, Step, StepMap, Transaction } from "../kernel/index.ts";
import type { LetterIds } from "./letter-ids.ts";
import { lettersOf } from "./ranges.ts";

/** Places in a row in a page, and which letter of the line is the first of them. */
interface Piece {
  readonly from: number;
  readonly size: number;
  readonly at: number;
}
/** Places in a row that a step wrote, or took away: which of its ranges, and how far in. */
interface Inside extends Piece {
  readonly range: number;
  readonly offset: number;
}

interface Part {
  /** Where the range is in the page that is walked from, and where in the other one. */
  readonly start: number;
  readonly end: number;
  readonly to: number;
}
const partsOf = (map: StepMap, isBack: boolean): readonly Part[] => {
  const out: Part[] = [];
  map.forEach((from, to, start, end) => {
    out.push(isBack ? { start, end, to: from } : { start: from, end: to, to: start });
  });
  return out;
};

/** Cuts a piece at the ranges of a step: what is outside of them has another place behind it, `inside` is told the rest. */
function across(
  piece: Piece,
  map: StepMap,
  isBack: boolean,
  inside: (piece: Inside) => void,
): readonly Piece[] {
  const out: Piece[] = [];
  const { from, size, at } = piece;
  const end = from + size;
  let pos = from;
  let by = 0;
  const upTo = (to: number): void => {
    if (to > pos) out.push({ from: pos + by, size: to - pos, at: at + pos - from });
  };
  const parts = partsOf(map, isBack);
  const sizes = partsOf(map, !isBack);
  parts.forEach((part, range) => {
    const until = Math.min(end, Math.max(pos, part.start));
    upTo(until);
    pos = until;
    const stop = Math.min(end, part.end);
    if (stop > pos && pos >= part.start) {
      const offset = pos - part.start;
      inside({ from: pos, size: stop - pos, at: at + pos - from, range, offset });
      pos = stop;
    }
    const other = sizes[range];
    by = part.to + (other ? other.end - other.start : 0) - part.end;
  });
  upTo(end);
  return out;
}

/** The page a rebase began with, and what came of it. */
export interface Rebased {
  /** My changes taken back, those of the others, and mine on top of them. */
  readonly way: Transaction;
  /** The first step of mine that is on top. */
  readonly top: number;
  /** My changes as I made them, and the page after them. */
  readonly mine: readonly Step[];
  readonly my: ProseNode;
  /** The page after the changes of the others. */
  readonly their: ProseNode;
  /** Lines that nothing happened to. */
  readonly same: ReadonlySet<ProseNode>;
}

/**
 * Gives the letters of the page after a rebase the numbers they have on the two pages it was made of. Each one is
 * followed back through the steps: it stood on the page of the others, or a step of mine wrote it, and that step says
 * which letter it is on mine. Nothing is compared, so equal words in two lines are not taken for each other. A line
 * that one of the two pages has as it is has its numbers already.
 */
export function nameRebased(ids: LetterIds, { way, top, mine, my, their, same }: Rebased): void {
  const { maps } = way.mapping;
  const myMaps = mine.map((step) => step.getMap());
  const numbersAt = (doc: ProseNode, from: number, size: number): readonly number[] => {
    const $from = doc.resolve(from);
    return $from.parent.isTextblock
      ? ids.of($from.parent).slice($from.parentOffset, $from.parentOffset + size)
      : [];
  };
  const textAt = (doc: ProseNode, from: number): string => {
    const $from = doc.resolve(from);
    return lettersOf($from.parent, $from.parentOffset, $from.parentOffset + 1);
  };
  const names: (readonly [ProseNode, readonly number[]])[] = [];
  way.doc.descendants((line, pos) => {
    if (!line.isTextblock) return true;
    if (same.has(line) || ids.has(line)) return false;
    const row = new Array<number | null>(line.content.size).fill(null);
    const text = lettersOf(line, 0, line.content.size);
    const found = (doc: ProseNode, { from, size, at }: Piece): void => {
      numbersAt(doc, from, size).forEach((id, i) => {
        if (textAt(doc, from + i) === text[at + i]) row[at + i] = id;
      });
    };
    /** Written by this step of mine (at its place in `mine`): where is it on my page? */
    const fromMine = (step: number, { range, offset, size, at }: Inside): void => {
      const map = myMaps[step];
      const part = map && partsOf(map, true)[range];
      if (!part || part.end - part.start < offset + size) return;
      let pieces: readonly Piece[] = [{ from: part.start + offset, size, at }];
      for (const next of myMaps.slice(step + 1))
        pieces = pieces.flatMap((piece) => across(piece, next, false, () => undefined));
      for (const piece of pieces) found(my, piece);
    };
    let pieces: readonly Piece[] =
      line.content.size > 0 ? [{ from: pos + 1, size: line.content.size, at: 0 }] : [];
    for (let i = maps.length - 1; i >= top; i--) {
      const map = maps[i];
      if (!map) continue;
      const step = mine.length - 1 - (way.mapping.getMirror(i) ?? Number.NaN);
      pieces = pieces.flatMap((piece) => across(piece, map, true, (one) => fromMine(step, one)));
    }
    for (const piece of pieces) found(their, piece);
    names.push([line, row.map((id) => id ?? ids.fresh())]);
    return false;
  });
  for (const [line, numbers] of names) ids.name(line, numbers);
}
