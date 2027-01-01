import { AttrStep, Fragment, type ProseNode, type Transaction } from "../kernel/index.ts";

/**
 * The ranges of the new document a transaction replaced.
 *
 * @example
 * changedRanges(tr); // [[12, 15]]
 * @since 0.1.0
 */
export function changedRanges(tr: Transaction): [number, number][] {
  const out: [number, number][] = [];
  tr.mapping.maps.forEach((map, i) => {
    const rest = tr.mapping.slice(i + 1);
    map.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
      out.push([rest.map(newStart, -1), rest.map(newEnd, 1)]);
    });
  });
  return out;
}

/** The ranges of the last document that a group of transactions touched, also where only an attribute changed. */
export function touchedRanges(trs: readonly Transaction[]): [number, number][] {
  let ranges: [number, number][] = [];
  for (const tr of trs) {
    // Carry earlier ranges through this transaction, then add its own changed ranges.
    ranges = ranges.map(([from, to]) => [tr.mapping.map(from, -1), tr.mapping.map(to, 1)]);
    tr.steps.forEach((step, i) => {
      const rest = tr.mapping.slice(i + 1);
      if (step instanceof AttrStep) {
        const { pos } = step as unknown as { pos: number }; // as-ok: AttrStep.pos is a documented field
        ranges.push([rest.map(pos, -1), rest.map(pos + 1, 1)]);
      } else
        step.getMap().forEach((_os, _oe, newStart, newEnd) => {
          ranges.push([rest.map(newStart, -1), rest.map(newEnd, 1)]);
        });
    });
  }
  return ranges;
}

type Visit = (node: ProseNode, pos: number) => boolean;

/**
 * `doc.nodesBetween`, for a small range of a long page. That one counts its way there from the first block, for each
 * caller again; here the place is looked up, which the engine remembers for all of them.
 */
export function nodesAround(doc: ProseNode, from: number, to: number, visit: Visit): void {
  const $to = doc.resolve(to);
  let first = $to.index(0);
  let pos = $to.depth > 0 ? $to.before(1) : to - $to.textOffset;
  while (pos > from && first > 0) pos -= doc.child(--first).nodeSize;
  Fragment.from(doc.children.slice(first, $to.indexAfter(0))).nodesBetween(
    from - pos,
    to - pos,
    visit,
    pos,
  );
}
