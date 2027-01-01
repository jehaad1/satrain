import { nodesAround, touchedRanges } from "../internal/changed-ranges.ts";
import { isRemote } from "../internal/transactions.ts";
import { Plugin, type ProseNode, type Transaction } from "../kernel/index.ts";
import { cleanNode, sharedMark } from "./clean.ts";

/** Where a format was given, which no step map tells. */
function markedRanges(trs: readonly Transaction[]): [number, number][] {
  return trs.flatMap((tr, n) =>
    tr.steps.flatMap((step, i): [number, number][] => {
      const { from, to, mark } = step as { from?: number; to?: number; mark?: unknown }; // as-ok: which kinds have them
      if (!mark || from === undefined || to === undefined) return [];
      const rest = [tr.mapping.slice(i + 1), ...trs.slice(n + 1).map((later) => later.mapping)];
      const now = (pos: number, side: -1 | 1): number =>
        rest.reduce((at, mapping) => mapping.map(at, side), pos);
      return [[now(from, -1), now(to, 1)]];
    }),
  );
}

/**
 * The others see what somebody puts in only after it was checked (`clean.ts`): a picture of 250 percent is one of 100
 * on their pages. So the same check runs here, on the page of the writer, and all have one page (EC-SYN-83). Only what
 * a change touched is looked at, and each set of attributes once.
 */
export function sameForAll(): Plugin {
  const seen = new WeakSet<object>();
  const correct = (tr: Transaction, node: ProseNode, pos: number): void => {
    const { schema } = node.type;
    if (!node.isText && !seen.has(node.attrs)) {
      const clean = cleanNode(schema, node.type.name, node.attrs);
      if (clean === node.attrs) seen.add(node.attrs);
      else
        for (const [key, value] of Object.entries(clean))
          if (!Object.is(value, node.attrs[key])) tr.setNodeAttribute(pos, key, value);
    }
    for (const mark of node.marks) {
      if (seen.has(mark.attrs)) continue;
      const clean = sharedMark(schema, mark.type.name, mark.attrs);
      if (!clean || clean.eq(mark)) seen.add(mark.attrs);
      else tr.removeMark(pos, pos + node.nodeSize, mark).addMark(pos, pos + node.nodeSize, clean);
    }
  };
  return new Plugin({
    appendTransaction(trs, _before, state) {
      if (!trs.some((tr) => tr.docChanged) || trs.every(isRemote)) return null;
      const { tr } = state;
      for (const [from, to] of [...touchedRanges(trs), ...markedRanges(trs)])
        nodesAround(state.doc, from, to, (node, pos) => {
          correct(tr, node, pos);
          return true;
        });
      if (!tr.docChanged) return null;
      return state.storedMarks ? tr.setStoredMarks(state.storedMarks) : tr;
    },
  });
}
