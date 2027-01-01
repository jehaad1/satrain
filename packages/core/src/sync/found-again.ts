import type { ProseNode, ReplaceStep, Step, Transform } from "../kernel/index.ts";
import { carriesBlocks } from "./block-steps.ts";
import type { Letters } from "./follow.ts";
import type { LetterIds } from "./letter-ids.ts";
import { inRuns, matches } from "./letters.ts";
import { lettersOf, type Range } from "./ranges.ts";

/** One letter that was written, and its number. */
interface Written {
  readonly letter: string;
  readonly id: number;
}

/** Where the page has what these steps wrote as blocks or as words: a move, or a repair. What is typed comes by the letter. */
function wordsOf({ steps, mapping }: Transform): readonly Range[] {
  return steps.flatMap((step: Step, i) => {
    const { slice } = step as Partial<Pick<ReplaceStep, "slice">>; // as-ok: which kinds have one
    if (
      !slice ||
      (!carriesBlocks(step) && slice.content.textBetween(0, slice.content.size).length < 2)
    )
      return [];
    const rest = mapping.slice(i + 1);
    const out: Range[] = [];
    step.getMap().forEach((_from, _to, start, end) => {
      out.push({ from: rest.map(start, 1), to: rest.map(end, -1) });
    });
    return out;
  });
}

/**
 * Words that a change took from one place and wrote at another are known again when they are long enough. Of a shorter
 * piece it is not certain: two letters may be any others. But when all that a line lost is there again, in its order,
 * among what the same change wrote as blocks or words, nothing of it was deleted: it was moved, maybe in pieces.
 */
export function foundAgain(
  ids: LetterIds,
  tr: Transform,
  { wrote, took }: { readonly wrote: readonly number[]; readonly took: readonly Letters[] },
): void {
  const places = wordsOf(tr);
  if (places.length === 0) return;
  const open = new Set(wrote);
  const there = new Set<number>();
  const lines: { readonly node: ProseNode; readonly letters: readonly Written[] }[] = [];
  tr.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (!ids.has(node)) return false;
    const text = lettersOf(node, 0, node.content.size);
    const letters = ids.of(node).flatMap((id, i) => {
      there.add(id);
      const at = pos + 1 + i;
      const isOne = open.has(id) && places.some(({ from, to }) => from <= at && at < to);
      return isOne ? [{ letter: text[i] ?? "", id }] : [];
    });
    if (letters.length > 0) lines.push({ node, letters });
    return false;
  });
  if (lines.length === 0) return;
  const now = new Map<number, number>();
  const find = (lost: readonly Written[]): boolean => {
    const words = lost.map(({ letter }) => letter).join("");
    for (const some of [
      ...lines.map(({ letters }) => letters),
      lines.flatMap((one) => one.letters),
    ]) {
      const free = some.filter(({ id }) => !now.has(id));
      const match = matches(words, free.map(({ letter }) => letter).join(""));
      if (match.includes(-1)) continue;
      match.forEach((to, i) => {
        const [is, was] = [free[to]?.id, lost[i]?.id];
        if (is !== undefined && was !== undefined) now.set(is, was);
      });
      return true;
    }
    return false;
  };
  for (const { text, ids: own } of took) {
    const lost = own.map((id, i) =>
      id === null || there.has(id) ? null : { letter: text[i] ?? "", id },
    );
    const all = lost.filter((one) => one !== null);
    if (all.length === 0 || find(all)) continue;
    const rows = inRuns(lost.flatMap((one, i) => (one ? [i] : [])));
    if (rows.length > 1)
      for (const { from, to } of rows) find(lost.slice(from, to).filter((one) => one !== null));
  }
  if (now.size === 0) return;
  for (const { node } of lines)
    ids.name(
      node,
      ids.of(node).map((id) => now.get(id) ?? id),
    );
}
