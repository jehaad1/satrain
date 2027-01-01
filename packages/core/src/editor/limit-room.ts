import { countGraphemes, graphemeStarts } from "../io/stats.ts";
import { Fragment, type ProseNode } from "../kernel/index.ts";
import type { GuardState } from "./mode-guard.ts";

/** How many grapheme clusters still fit when `selected` text is about to be replaced (`Infinity` without a limit). */
export function limitRoom(state: GuardState, docText: string, selected: string): number {
  if (!Number.isFinite(state.maxCharacters)) return Number.POSITIVE_INFINITY;
  return Math.max(0, state.maxCharacters - (countGraphemes(docText) - countGraphemes(selected)));
}

/** Keep the first `budget` grapheme clusters of a fragment (text cut at cluster boundaries, atoms count as one). */
export function truncateFragment(fragment: Fragment, budget: number): Fragment {
  let left = budget;
  const cut = (frag: Fragment): Fragment => {
    const kept: ProseNode[] = [];
    frag.forEach((node) => {
      if (left <= 0) return;
      if (node.isText) {
        const starts = graphemeStarts(node.text ?? "");
        const take = Math.min(left, starts.length);
        left -= take;
        kept.push(take === starts.length ? node : node.cut(0, starts[take] ?? 0));
      } else if (node.isLeaf) {
        kept.push(node);
        left -= 1;
      } else {
        const inner = cut(node.content);
        if (inner.size > 0 || node.content.size === 0) kept.push(node.copy(inner));
      }
    });
    return Fragment.fromArray(kept);
  };
  return cut(fragment);
}
