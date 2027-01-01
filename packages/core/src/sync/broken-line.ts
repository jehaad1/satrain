import type { ProseNode } from "../kernel/index.ts";
import { matches } from "./letters.ts";
import { changeOf } from "./merge-line.ts";
import { isIn, wordsOf } from "./place-again.ts";

/** A line that only one side has. */
interface MadeLine {
  readonly made: ProseNode;
  /** The same line on the page. */
  readonly here: ProseNode;
}

type Nodes = ReadonlyMap<string, { readonly node: ProseNode }>;
interface Lines {
  readonly base: Nodes;
  readonly mine: Nodes;
  readonly theirs: Nodes;
  readonly now: Nodes;
}

/** The lines that only one side has: as it wrote them, and as they are on the page. */
export const madeLines = ({ base, mine, theirs, now }: Lines): readonly MadeLine[] =>
  [...mine, ...theirs].flatMap(([id, { node }]) => {
    const here = now.get(id)?.node;
    return base.has(id) || !here || !node.isTextblock ? [] : [{ made: node, here }];
  });

/**
 * One side broke this line more than once, so what the other did in it can be in several of the lines behind it. Is
 * all of it on the page, and nothing else? Only where the other one took nothing out, and the new lines still stand
 * right behind this one on that side.
 */
export function isAllBehind(id: string, was: ProseNode, other: ProseNode, lines: Lines): boolean {
  const { base, mine, theirs, now } = lines;
  const side = mine.get(id)?.node === other ? theirs : mine;
  const ids = [...side.keys()];
  const broken = side.get(id)?.node;
  if (!broken) return false;
  let [made, here] = [wordsOf(broken), wordsOf(now.get(id)?.node)];
  let count = 0;
  for (const next of ids.slice(ids.indexOf(id) + 1)) {
    const [line, there] = [side.get(next)?.node, now.get(next)?.node];
    if (base.has(next) || !line?.isTextblock || !there) break;
    made += wordsOf(line);
    here += wordsOf(there);
    count++;
  }
  const [old, theirWords] = [wordsOf(was), wordsOf(other)];
  if (count < 2 || !isIn(old, theirWords)) return false;
  const size = made.length + theirWords.length - old.length;
  return here.length === size && isIn(made, here) && isIn(theirWords, here);
}

/**
 * One side broke this line (`was`), and what the other wrote in it went along with the end, into one of the lines that
 * were made: is all of it on the page? A letter that is in neither of the two says no.
 */
export function isAllThere(
  was: ProseNode,
  broken: ProseNode,
  other: ProseNode,
  lines: readonly MadeLine[],
): boolean {
  const change = changeOf(was.content, broken.content);
  const end = change ? was.textBetween(change.from, change.to) : "";
  if (!end || lines.length === 0) return false;
  const words = wordsOf(other);
  const old = new Set(matches(wordsOf(was), words));
  const written = words
    .split("")
    .filter((_, i) => !old.has(i))
    .join("");
  return lines.some(({ made, here }) => {
    // Whoever broke the line may have written in the end of it since, or taken something out.
    const left = matches(end, wordsOf(made)).filter((to) => to >= 0).length;
    const isEnd = left === end.length || (left > 2 && left >= end.length / 2);
    return isEnd && isIn(written, wordsOf(broken) + wordsOf(here));
  });
}
