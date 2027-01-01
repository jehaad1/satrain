import type { Mapping, ProseNode, ResolvedPos } from "../kernel/index.ts";

/** A part of a page, by place. */
export interface Range {
  readonly from: number;
  readonly to: number;
}

/** The id of a block, if it has one. */
export const idOf = (node: ProseNode): string | null => {
  const id: unknown = node.attrs["id"];
  return typeof id === "string" ? id : null;
};

/** What a change (or some of its steps) added, in the page after it. */
export function addedRanges(
  mapping: Mapping,
  first = 0,
  end: number = mapping.maps.length,
): readonly Range[] {
  const out: Range[] = [];
  mapping.maps.forEach((map, i) => {
    if (i < first || i >= end) return;
    const rest = mapping.slice(i + 1);
    map.forEach((_a, _b, start, stop) => {
      const [from, to] = [rest.map(start, 1), rest.map(stop, -1)];
      if (to > from) out.push({ from, to });
    });
  });
  return out;
}

/** What a change took away, in the page before it. */
export function removedRanges(mapping: Mapping): readonly Range[] {
  const out: Range[] = [];
  mapping.maps.forEach((map, i) => {
    // (`Mapping.invert` takes all maps, also of a slice.)
    const earlier = mapping.maps.slice(0, i).reverse();
    const back = (pos: number, side: number): number =>
      earlier.reduce((at, step) => step.invert().map(at, side), pos);
    map.forEach((start, end) => {
      const [from, to] = [back(start, 1), back(end, -1)];
      if (to > from) out.push({ from, to });
    });
  });
  return out;
}

/** Letters of a line; what is no letter (a mention) counts as one. */
export const lettersOf = (node: ProseNode, from: number, to: number): string =>
  node.textBetween(from, to, undefined, "\ufffc");

/**
 * What the line at this place goes by: its id, or the one of the block it begins (the title of a toggle has none of
 * its own, and is the paragraph that was made into the toggle).
 */
export function lineId($at: ResolvedPos): string | null {
  if (!$at.parent.isTextblock) return null;
  for (let depth = $at.depth; depth > 0; depth--) {
    const id = idOf($at.node(depth));
    if (id !== null) return id;
    if ($at.index(depth - 1) > 0) return null;
  }
  return null;
}

/** A line of text and where it begins (its first letter). */
export interface Line {
  readonly node: ProseNode;
  readonly start: number;
}

/** Every line of a page by what it goes by. */
export function linesOf(
  doc: ProseNode,
  skip: (pos: number) => boolean = () => false,
): ReadonlyMap<string, Line> {
  const out = new Map<string, Line>();
  const walk = (parent: ProseNode, start: number, inherited: string | null): void =>
    parent.forEach((node, offset, index) => {
      const id = idOf(node) ?? (index === 0 ? inherited : null);
      const at = start + offset + 1;
      if (skip(at - 1)) return;
      if (!node.isTextblock) walk(node, at, id);
      else if (id !== null && !out.has(id)) out.set(id, { node, start: at });
    });
  walk(doc, 0, null);
  return out;
}
