import { ReplaceAroundStep, type Transaction } from "../kernel/index.ts";
import { isBlockId } from "./generate.ts";

/**
 * The id a block had before it was made another kind (a heading that becomes the line of a list). The engine writes
 * such a block anew around its words, without attributes, and it would lose its name: comments, links and the undo of
 * another person look for it.
 */
export function formerId(trs: readonly Transaction[], at: number): string | null {
  let pos = at;
  for (const tr of [...trs].reverse())
    for (let i = tr.steps.length - 1; i >= 0; i--) {
      const step = tr.steps[i];
      if (
        step instanceof ReplaceAroundStep &&
        step.from === pos &&
        step.insert === 1 &&
        step.slice.content.childCount === 1 &&
        step.slice.size === 2 &&
        step.gapFrom === step.from + 1 &&
        step.gapTo === step.to - 1
      ) {
        const id: unknown = tr.docs[i]?.nodeAt(pos)?.attrs["id"];
        return typeof id === "string" && isBlockId(id) ? id : null;
      }
      pos = step?.getMap().invert().map(pos, 1) ?? pos;
    }
  return null;
}
