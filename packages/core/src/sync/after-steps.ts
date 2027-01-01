import { type ProseNode, type Step, type Transaction, Transform } from "../kernel/index.ts";
import { follow } from "./follow.ts";
import { foundAgain } from "./found-again.ts";
import type { LetterIds } from "./letter-ids.ts";

/**
 * The page after these steps, and the numbers of its letters. `null` when a step does not fit. They are followed as one
 * change, which knows words again wherever they went. A few letters alone could be any others: see `foundAgain`.
 */
export function afterSteps(
  ids: LetterIds,
  base: ProseNode,
  steps: readonly Step[],
): ProseNode | null {
  const tr = new Transform(base);
  try {
    for (const step of steps) if (tr.maybeStep(step).failed) return null;
    // as-ok: `follow` reads the pages, the steps and the mapping
    const delta = follow(ids, tr as unknown as Transaction, [], false, false);
    if (steps.length > 1 && delta.wrote.length > 0 && delta.took.length > 0)
      foundAgain(ids, tr, delta);
  } catch {
    return null;
  }
  return tr.doc;
}
