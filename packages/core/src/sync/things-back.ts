import { leafText } from "../io/text.ts";
import { Fragment, type ProseNode } from "../kernel/index.ts";
import { wordsOf } from "./place-again.ts";

/** So many letters around a place say where it is. */
const FAR = 200;

/** How many letters the ends (or the beginnings) of the two have in common. */
function shared(a: string, b: string, atEnd: boolean): number {
  const most = Math.min(a.length, b.length, FAR);
  let n = 0;
  while (n < most && (atEnd ? a.at(-1 - n) === b.at(-1 - n) : a[n] === b[n])) n++;
  return n;
}

/** The place in `line` that has most of these letters around it; its end when it has none of them. */
function placeOf(line: string, before: string, after: string): number {
  let best = { at: line.length, near: 0 };
  for (let at = 0; at <= line.length; at++) {
    const near =
      shared(line.slice(Math.max(0, at - FAR), at), before, true) +
      shared(line.slice(at, at + FAR), after, false);
    if (near > best.near) best = { at, near };
  }
  return best.at;
}

const timesIn = (text: string, words: string): number => text.split(words).length - 1;
const plain = (line: ProseNode): string =>
  line.textBetween(0, line.content.size, undefined, leafText);

/**
 * One side made a line of another kind of it (code), the other one wrote a mention or a formula in it: the rebase left
 * that out, for there is no place for it. Its words come back where it stood.
 */
export function withThings(now: ProseNode, was: ProseNode, sides: readonly ProseNode[]): ProseNode {
  let line = now;
  const fits = (thing: ProseNode): boolean =>
    thing.isText || now.type.contentMatch.matchType(thing.type) !== null;
  const says = (part: Fragment): string =>
    part.textBetween(0, part.size, undefined, (leaf) => (fits(leaf) ? "\ufffc" : leafText(leaf)));
  const said = { was: plain(was), sides: sides.map(plain) };
  const all = new Map<string, number>();
  /** How often the two together say these words: what was there, and what each of them added or took away. */
  const wanted = (words: string): number => {
    const known = all.get(words);
    if (known !== undefined) return known;
    const n = said.sides.reduce(
      (sum, side) => sum + timesIn(side, words),
      -timesIn(said.was, words),
    );
    all.set(words, n);
    return n;
  };
  // First where nothing like it stands yet. The same words beside its place may be somebody else's: then it is counted.
  const bring = (side: ProseNode, isBeside: boolean): void =>
    side.forEach((thing, offset) => {
      const words = fits(thing) ? "" : leafText(thing);
      if (!words || timesIn(plain(line), words) >= wanted(words)) return;
      const text = wordsOf(line);
      const at = placeOf(
        text,
        says(side.content.cut(0, offset)),
        says(side.content.cut(offset + thing.nodeSize)),
      );
      if (!isBeside && (text.startsWith(words, at) || text.slice(0, at).endsWith(words))) return;
      const added = Fragment.from(line.type.schema.text(words));
      line = line.copy(line.content.cut(0, at).append(added).append(line.content.cut(at)));
    });
  for (const isBeside of [false, true]) for (const side of sides) bring(side, isBeside);
  return line;
}
