import type { ProseNode } from "../kernel/index.ts";
import { changeOf, lineOf } from "./merge-line.ts";

type Blocks = ReadonlyMap<string, { readonly node: ProseNode }>;

/** Words the other side wrote in a line, now in the line that an Enter made of the end of it. */
export interface Along {
  readonly words: string;
  /** The line they were written in. */
  readonly source: string;
}

/** How much of this line is still what it was made of. */
function kinship(was: ProseNode, made: ProseNode): number {
  if (was.textContent.includes(made.textContent)) return made.content.size;
  const change = changeOf(was.content, made.content);
  return change ? made.content.size - (change.newTo - change.from) : made.content.size;
}

/** The line in which the other side wrote these words: of several, the one the new line was most likely a part of. */
function sourceOf(
  words: string,
  made: ProseNode,
  base: Blocks,
  other: Blocks,
  isExact = false,
): string | null {
  let best: string | null = null;
  let most = -1;
  for (const [id, { node }] of base) {
    const [was, next] = [lineOf(node)?.node, lineOf(other.get(id)?.node)?.node];
    const change = was && next && changeOf(was.content, next.content);
    if (!change || change.newTo === change.from) continue;
    const written = next.textBetween(change.from, change.newTo);
    const isIt = isExact ? words === written : words.includes(written) || written.includes(words);
    if (!isIt) continue;
    const near = kinship(was, made);
    if (near > most) [best, most] = [id, near];
  }
  return best;
}

/** What lines that only one side has say more than on that side: an Enter took it there. */
export function cameAlong(
  now: Blocks,
  base: Blocks,
  mine: Blocks,
  theirs: Blocks,
): readonly Along[] {
  const out: Along[] = [];
  for (const [id, { node }] of now) {
    if (base.has(id) || !node.isTextblock) continue;
    const made = (mine.get(id) ?? theirs.get(id))?.node;
    const change = made && changeOf(made.content, node.content);
    if (!change || change.newTo === change.from) continue;
    const words = node.textBetween(change.from, change.newTo);
    const source = sourceOf(words, made, base, mine.has(id) ? theirs : mine);
    if (source !== null) out.push({ words, source });
  }
  return out;
}

/**
 * A line that only one side has stands on the page twice, and one of the two can be older than what its writer has. It
 * should be as they have it, unless one of the two also has what the other side wrote in the line it was broken from.
 */
export function settled(
  id: string,
  copy: ProseNode,
  { base, mine, theirs, now }: Readonly<Record<"base" | "mine" | "theirs" | "now", Blocks>>,
): ProseNode | null {
  const made = (mine.get(id) ?? theirs.get(id))?.node;
  if (base.has(id) || !made?.isTextblock || (mine.has(id) && theirs.has(id))) return null;
  const both = [now.get(id)?.node, copy].filter((node) => node !== undefined);
  const more = both.find((node) => {
    const change = changeOf(made.content, node.content);
    if (!change || change.to > change.from) return false;
    const words = node.textBetween(change.from, change.newTo);
    return sourceOf(words, made, base, mine.has(id) ? theirs : mine, true) !== null;
  });
  return more ?? made;
}
