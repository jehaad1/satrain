import type { Mapping, ProseNode } from "../kernel/index.ts";
import { linesAt } from "./follow.ts";
import type { LetterIds } from "./letter-ids.ts";
import { addedRanges, lineId, linesOf, type Range } from "./ranges.ts";

/** A place in a line, by the letters around it: the line may be taken away and written again somewhere else. */
export interface Spot {
  readonly line: string | null;
  /** The numbers of the letters in the line. */
  readonly ids: readonly number[];
  readonly offset: number;
  /** The letter it stays with: the one before it, or (at the beginning of a line, or of a selection) the one behind. */
  readonly side: -1 | 1;
}

/** The spot at a position, `null` when that is not in a line of text. */
export function spotAt(
  ids: LetterIds,
  doc: ProseNode,
  pos: number,
  side: -1 | 1 = -1,
): Spot | null {
  const $pos = doc.resolve(pos);
  const { parent, parentOffset: offset } = $pos;
  if (!parent.isTextblock) return null;
  const turned = offset === 0 ? 1 : offset === parent.content.size ? -1 : side;
  return { line: lineId($pos), ids: ids.of(parent), offset, side: turned };
}

/**
 * A caret whose letter a change took away and wrote again at another place, or in the same line made anew: the place
 * beside that letter now. `null` when the letter is where it was, or gone for good.
 */
export function goAlong(
  ids: LetterIds,
  before: ProseNode,
  after: ProseNode,
  mapping: Mapping,
  pos: number,
  side: -1 | 1 = -1,
  isRange = false,
): number | null {
  const spot = spotAt(ids, before, pos, side);
  if (!spot) return null;
  const lineGone = mapping.mapResult(pos - spot.offset - 1, 1).deletedAfter;
  if (spot.ids.length > 0 ? staysBeside(spot, mapping, pos) : !lineGone) return null;
  return findSpot(ids, spot, after, addedRanges(mapping), lineGone, isRange);
}

/**
 * Where this letter is on the page, in whatever line: of two copies of it one may have gone, and the other one stands
 * where nothing was changed. It goes over the lines without looking into them.
 */
function placeOf(ids: LetterIds, id: number, doc: ProseNode): number | null {
  if (Number.isNaN(id)) return null;
  let hit: number | null = null;
  doc.descendants((node, pos) => {
    if (hit !== null) return false;
    if (!node.isTextblock) return true;
    const at = ids.find(node, id);
    if (at >= 0) hit = pos + 1 + at;
    return false;
  });
  return hit;
}

/** The letter it stays with is one that the change did not touch. */
export function staysBeside(spot: Spot, mapping: Mapping, pos: number): boolean {
  if (spot.ids.length === 0) return false;
  const at = mapping.mapResult(pos, spot.side);
  return !(spot.side < 0 ? at.deletedBefore : at.deletedAfter);
}

/** Look for the spot in what was written just now, and (`anew`) in the line that has its id. */
export function findSpot(
  ids: LetterIds,
  spot: Spot,
  doc: ProseNode,
  added: readonly Range[],
  anew: boolean,
  isRange = false,
): number | null {
  const line = anew && spot.line !== null ? linesOf(doc).get(spot.line) : undefined;
  // (Nobody goes on writing in the caption of what was made of the line.)
  const own = line && line.node.type.spec.isolating !== true ? line : undefined;
  const there = new Map<number, number>();
  for (const { node, start } of [...linesAt(doc, added), ...(own ? [own] : [])])
    ids.of(node).forEach((id, i) => {
      if (!there.has(id)) there.set(id, start + i);
    });
  const letter = spot.side < 0 ? spot.offset - 1 : spot.offset;
  const id = ids.now(spot.ids[letter] ?? Number.NaN);
  const at = there.get(id) ?? placeOf(ids, id, doc);
  if (at !== null) return spot.side < 0 ? at + 1 : at;
  if (!own) return null;
  // The line is there without that letter: beside the nearest one, first of all the one before it. A selection takes
  // nothing in that was not in it: its start looks only at what follows, its end (`isRange`) only at what is before.
  const { offset } = spot;
  for (let i = 0; i < Math.max(offset, spot.ids.length - offset); i++) {
    const before = there.get(ids.now(spot.ids[offset - 1 - i] ?? Number.NaN));
    if (before !== undefined && (spot.side < 0 || offset === 0)) return before + 1;
    const behind = there.get(ids.now(spot.ids[offset + i] ?? Number.NaN));
    if (isRange && spot.side < 0) continue;
    if (behind !== undefined) return behind;
  }
  return spot.side < 0 || spot.offset === 0 ? own.start : own.start + own.node.content.size;
}
