import { Slice, type Step } from "../kernel/index.ts";
import { idOf } from "./merge-line.ts";

/**
 * Does this step put whole existing blocks back into the document (a sort, a move, a cut and paste)? Such a step carries
 * a copy of those blocks, and the copy knows nothing of what someone else typed in them meanwhile. A split names the
 * block it opens as well, but only its two open halves.
 */
export function carriesBlocks(step: Step): boolean {
  const slice: unknown = "slice" in step ? step.slice : null;
  if (!(slice instanceof Slice)) return false;
  let found = false;
  slice.content.forEach((node, _offset, i) => {
    const open =
      (i === 0 && slice.openStart > 0) || (i === slice.content.childCount - 1 && slice.openEnd > 0);
    found ||= !open && node.isBlock && idOf(node) !== null;
  });
  return found;
}

/** How much this step takes away. */
const taken = (step: Step): number => {
  const { from, to } = step as { from?: number; to?: number }; // as-ok: which kinds have them
  return "slice" in step ? (to ?? 0) - (from ?? 0) : 0;
};

/** Does one side take words away and write some (the same ones, maybe), and the other one change a format? */
export function meetsFormat(one: readonly Step[], other: readonly Step[]): boolean {
  const isFormat = (step: Step): boolean => "mark" in step;
  const isRewrite = (all: readonly Step[]): boolean =>
    all.some((step) => taken(step) > 0) &&
    all.some((step) => "slice" in step && step.slice instanceof Slice && step.slice.size > 0);
  return (one.some(isFormat) && isRewrite(other)) || (other.some(isFormat) && isRewrite(one));
}

/** Does this step take away more than a letter? A whole block may be in it. */
export const mayDeleteBlocks = (step: Step): boolean => taken(step) > 1;
