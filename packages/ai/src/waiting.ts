import type { Operation } from "@satrain/core";
import type { ReviewItem } from "./agent.ts";

/** How a change looks without the hash it was read with: the same wish is the same wish after another read. */
const shape = (operations: readonly Operation[]): string =>
  JSON.stringify(operations, (key, value: unknown) => {
    if (key === "baseHash") return undefined;
    if (typeof value !== "object" || value === null || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)));
  });

/** The one block whose words a change decides about: it writes them anew, or takes the block out. */
function decides(operations: readonly Operation[]): string | null {
  const [op, more] = operations;
  if (!op || more) return null;
  if (op.op === "delete_blocks") return op.ids.length === 1 ? (op.ids[0] ?? null) : null;
  return op.op === "update_block" && (op.text ?? op.markdown ?? op.content) !== undefined
    ? op.id
    : null;
}

/**
 * A model does not see its waiting changes in the document, and proposes them again. Two cards that say the same, or
 * that disagree about one block, are nothing a person could decide about.
 *
 * `same`: it is there already. `newer`: it takes the place of the one that waits for the same block.
 */
export function compareWaiting(
  items: readonly ReviewItem[],
  operations: readonly Operation[],
): { readonly kind: "same" | "newer"; readonly item: ReviewItem } | null {
  const wanted = shape(operations);
  const same = items.find((i) => i.status !== "failed" && shape(i.operations) === wanted);
  if (same && same.status !== "accepted") return { kind: "same", item: same };
  const block = decides(operations);
  const older = block
    ? items.find((i) => i.status === "pending" && decides(i.operations) === block)
    : undefined;
  return older ? { kind: "newer", item: older } : null;
}
