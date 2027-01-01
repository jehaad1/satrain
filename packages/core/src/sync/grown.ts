import type { Transaction } from "../kernel/index.ts";
import type { Place } from "./follow.ts";
import type { LetterIds } from "./letter-ids.ts";

/** Things that one place was enough for, and that are words now. (Nothing else gets longer without being replaced.) */
export function grownIn(
  ids: LetterIds,
  { mapping, doc }: Transaction,
  was: readonly Place[],
): ReadonlyMap<number, readonly number[]> {
  const out = new Map<number, readonly number[]>();
  for (const { node, start } of was)
    node.forEach((thing, offset) => {
      if (thing.isText) return;
      const { pos, deletedAfter } = mapping.mapResult(start + offset, 1);
      const end = mapping.map(start + offset + 1, -1);
      if (deletedAfter || end - pos < 2) return;
      const $pos = doc.resolve(pos);
      if (!$pos.parent.isTextblock || end > $pos.end()) return;
      const [first, ...others] = ids
        .of($pos.parent)
        .slice($pos.parentOffset, $pos.parentOffset + end - pos);
      if (first !== undefined) out.set(first, others);
    });
  return out;
}
