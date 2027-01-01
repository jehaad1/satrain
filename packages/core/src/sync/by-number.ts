import { type ProseNode, Selection, type Transaction } from "../kernel/index.ts";
import { idOf, type Range } from "./ranges.ts";
import type { Undone } from "./words-back.ts";

/**
 * The history knows a step by its place. When somebody else moved the block that I wrote in, the place is gone, the
 * library does nothing, and what I want to take back is still there. This finds it by its numbers: the letters and the
 * blocks that this step made, in the order of the page. It writes nothing. A step that also took words away is left
 * alone when they are not back, because half of it would lose those words.
 */
export function leftOf(
  { ids, step }: Pick<Undone, "ids" | "step">,
  page: ProseNode,
): readonly Range[] {
  const out: { from: number; to: number }[] = [];
  const missing = new Set(step.took);
  page.descendants((node, pos, parent, index) => {
    if (parent?.canReplace(index, index + 1) && isOnlyMine(node, { ids, step })) {
      out.push({ from: pos, to: pos + node.nodeSize });
      return false;
    }
    if (!node.isTextblock) return true;
    if (!ids.has(node)) return false;
    ids.of(node).forEach((id, i) => {
      missing.delete(id);
      if (!step.wrote.has(id)) return;
      const at = pos + 1 + i;
      const last = out.at(-1);
      if (last?.to === at) last.to++;
      else out.push({ from: at, to: at + 1 });
    });
    return false;
  });
  return missing.size > 0 ? [] : out;
}

/** A block that this step made, with nothing in it that anybody else made or wrote. */
function isOnlyMine(node: ProseNode, { ids, step }: Pick<Undone, "ids" | "step">): boolean {
  if (!step.made.has(idOf(node) ?? "")) return false;
  let isMine = true;
  const look = (one: ProseNode): boolean => {
    const id = idOf(one);
    if (id !== null && !step.made.has(id)) isMine = false;
    if (one.isTextblock && one.content.size > 0)
      isMine &&= ids.has(one) && ids.of(one).every((letter) => step.wrote.has(letter));
    return isMine && !one.isTextblock;
  };
  if (look(node)) node.descendants(look);
  return isMine;
}

/** Written into `tr`, with the caret at the place where the last of it was. */
export function takeByNumber(what: Pick<Undone, "ids" | "step">, tr: Transaction): void {
  const ranges = leftOf(what, tr.doc);
  for (const { from, to } of ranges.toReversed()) {
    const $from = tr.doc.resolve(from);
    const { parent } = $from;
    if (parent.isTextblock || parent.canReplace($from.index(), $from.index() + 1))
      tr.delete(from, to);
    // (Two blocks may each go, and not both: a line that has to stay is empty then.)
    else if ($from.nodeAfter?.isTextblock) tr.delete(from + 1, to - 1);
  }
  const last = ranges.at(-1);
  if (last) tr.setSelection(Selection.near(tr.doc.resolve(tr.mapping.map(last.from)), -1));
}
