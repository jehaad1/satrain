import type { ProseNode, Transaction } from "../kernel/index.ts";
import type { Place, Touched } from "./follow.ts";
import type { LetterIds } from "./letter-ids.ts";
import { lettersOf, type Range } from "./ranges.ts";

const textOf = (node: ProseNode): string => lettersOf(node, 0, node.content.size);

/**
 * An undo writes the very line of before, with the numbers its letters had then. Somebody may have taken some of them
 * out and brought them back since, as others: the line that stood here until now knows.
 */
export function renumber(
  ids: LetterIds,
  was: readonly Place[],
  is: readonly Place[],
  taken?: ReadonlySet<number>,
): void {
  for (const { node, line } of is) {
    if (line === null || !ids.has(node)) continue;
    const old = was.find((one) => one.line === line && textOf(one.node) === textOf(node));
    if (!old || old.node === node) continue;
    const own = ids.of(old.node);
    if (!own.some((id) => taken?.has(id))) ids.name(node, own);
  }
}

/**
 * Where a letter is now that a change replaced with the same words in the same place: an undo of bold writes them again
 * so, and a table may be put in the place of itself. However few they are, they are the letters they were.
 */
export function writtenAgain(
  tr: Transaction,
  { old, now }: Touched,
): (pos: number) => number | null {
  const wordsIn = (doc: ProseNode, { from, to }: Range): string | null => {
    const $from = doc.resolve(from);
    return $from.parent.isTextblock && to <= $from.end()
      ? lettersOf($from.parent, from - $from.start(), to - $from.start())
      : null;
  };
  const same = old.flatMap((was, i) => {
    const is = now[i];
    if (!is || was.to <= was.from || was.to - was.from !== is.to - is.from) return [];
    const words = wordsIn(tr.before, was);
    const isSame =
      words === null
        ? tr.before.slice(was.from, was.to).eq(tr.doc.slice(is.from, is.to))
        : words === wordsIn(tr.doc, is);
    return isSame ? [{ was, by: is.from - was.from }] : [];
  });
  return (pos) => {
    const one = same.find(({ was }) => was.from <= pos && pos < was.to);
    return one ? pos + one.by : null;
  };
}
