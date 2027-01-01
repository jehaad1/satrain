import type { ProseMark as Mark, ProseNode } from "../kernel/index.ts";
import type { LetterIds } from "./letter-ids.ts";

/** The look of each letter (bold, a color, a link, a comment) by its number. */
export type Looks = ReadonlyMap<number, readonly Mark[]>;

/** One format that is missing on some letters in a row, or that is there and should not be. */
export interface Look {
  readonly from: number;
  readonly to: number;
  readonly mark: Mark;
  readonly isOn: boolean;
}

/** The look of every letter in these lines. */
export function looksOf(ids: LetterIds, lines: readonly { readonly node: ProseNode }[]): Looks {
  const out = new Map<number, readonly Mark[]>();
  for (const { node } of lines) {
    const own = ids.of(node);
    node.forEach((child, at) => {
      for (let i = at; i < at + child.nodeSize; i++) out.set(own[i] ?? Number.NaN, child.marks);
    });
  }
  return out;
}

const without = (marks: readonly Mark[], others: readonly Mark[]): readonly Mark[] =>
  marks.filter((mark) => !mark.isInSet(others));

/** What a letter looks like after both: as they left it, with what I changed on top. */
function merged(
  was: readonly Mark[],
  mine: readonly Mark[],
  theirs: readonly Mark[],
): readonly Mark[] {
  const kept = without(theirs, without(was, mine));
  return without(mine, was).reduce((all: readonly Mark[], mark) => mark.addToSet(all), kept);
}

/** What a letter was, and what it should be now. */
interface Known {
  readonly was: readonly Mark[];
  readonly want: readonly Mark[];
}

/**
 * A letter that one of the two wrote while the other one gave a format to the words around it, or took one from them: it
 * is in the middle of them, so it looks like them, whoever was first.
 */
function between(
  marks: readonly Mark[],
  before: Known | undefined,
  behind: Known | undefined,
): readonly Mark[] {
  if (!before || !behind) return marks;
  const both = (some: (one: Known) => readonly Mark[]): readonly Mark[] =>
    some(before).filter((mark) => mark.isInSet(some(behind)));
  const gone = both(({ was, want }) => without(was, want));
  const came = both(({ was, want }) => without(want, was));
  return came.reduce((all: readonly Mark[], mark) => mark.addToSet(all), without(marks, gone));
}

/**
 * The formats that a rebase lost or gave to others: one person made words bold, and somebody moved and broke their line
 * meanwhile. The step finds them nowhere then, or also finds the line that came to stand between the two halves. It goes
 * by the letters that were there before, on all three pages. `lines` are those of the page now.
 */
export function looksLost(
  ids: LetterIds,
  lines: readonly { readonly node: ProseNode; readonly start: number }[],
  [base, mine, theirs]: readonly [Looks, Looks, Looks],
): readonly Look[] {
  const out: { from: number; to: number; mark: Mark; isOn: boolean }[] = [];
  const note = (at: number, mark: Mark, isOn: boolean): void => {
    const last = out.findLast((one) => one.isOn === isOn && one.mark.eq(mark));
    if (last?.to === at) last.to++;
    else out.push({ from: at, to: at + 1, mark, isOn });
  };
  for (const { node, start } of lines) {
    const known = ids.of(node).map((id): Known | undefined => {
      const [was, m, t] = [base.get(id), mine.get(id), theirs.get(id)];
      return was && m && t && { was, want: merged(was, m, t) };
    });
    // For each letter the nearest one behind it that is known.
    const behind: (Known | undefined)[] = [];
    for (let i = known.length - 1, next: Known | undefined; i >= 0; i--) {
      behind[i] = next;
      next = known[i] ?? next;
    }
    let before: Known | undefined;
    node.forEach((child, offset) => {
      for (let i = offset; i < offset + child.nodeSize; i++) {
        const want = known[i]?.want ?? between(child.marks, before, behind[i]);
        before = known[i] ?? before;
        for (const mark of without(child.marks, want)) note(start + i, mark, false);
        for (const mark of without(want, child.marks))
          if (node.type.allowsMarkType(mark.type)) note(start + i, mark, true);
      }
    });
  }
  // (First what goes: a color that stays would keep the new one away.)
  return out.sort((a, b) => Number(a.isOn) - Number(b.isOn));
}
