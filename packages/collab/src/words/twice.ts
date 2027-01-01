import * as Y from "yjs";
import type { Id, Say } from "./again.ts";
import { elementWith, type Kinds, lineIn, type Which } from "./blocks.ts";
import { bringBack } from "./homes.ts";
import { lettersOf, putBack } from "./letters.ts";
import { type Copy, isLetters, isSame } from "./notes.ts";

/** Letters that I took away because they were there twice, by the number they had at first: the line they went from. */
export type Twice = ReadonlyMap<string, string | null>;

export const nameOfLetter = ({ client, clock }: Id): string => `${client}-${clock}`;

/**
 * Of two copies of some words I took one away, and somebody else, who had not seen that, took the other one: they had
 * put the words back where they were (an undo of Enter), and that line is gone, because a third one had moved it. Nobody
 * meant to take them from the page. They come back into the line where I took them, or as the line they were last.
 */
export function twiceBack(
  tr: Y.Transaction,
  fragment: Y.XmlFragment,
  options: {
    readonly twice: Twice;
    /** The copies that this change told of. Of words that were only deleted there is none. */
    readonly heard: readonly Copy[];
    readonly firstOf: (id: Id) => Id;
    readonly whereNow: (id: Id) => Id | null;
    readonly say: Say;
    readonly kinds: Kinds;
  },
): readonly (() => void)[] {
  const { twice, heard, firstOf, whereNow, say, kinds } = options;
  if (twice.size === 0 || heard.length === 0) return [];
  const lines = new Map<Y.XmlElement, string | null>();
  const isLost: Which = (client, clock) => {
    const of = firstOf({ client, clock });
    return (
      twice.has(nameOfLetter(of)) &&
      heard.some((copy) => isSame(copy, { of, length: 1 })) &&
      whereNow(of) === null
    );
  };
  Y.iterateDeletedStructs(tr, tr.deleteSet, (item) => {
    const line = isLetters(item) && item.parent instanceof Y.XmlText ? item.parent.parent : null;
    if (!isLetters(item) || !(line instanceof Y.XmlElement) || lines.has(line)) return;
    for (let i = 0; i < item.length; i++) {
      const id = { client: item.id.client, clock: item.id.clock + i };
      if (!isLost(id.client, id.clock)) continue;
      lines.set(line, twice.get(nameOfLetter(firstOf(id))) ?? null);
      return;
    }
  });
  return [...lines].map(([line, name]) => () => {
    const letters = lettersOf(tr, line, isLost);
    if (!letters.keep.includes(true)) return;
    const from = elementWith(fragment, name, kinds);
    if (from) putBack(lineIn(from, kinds), letters, true, say, kinds);
    else bringBack(tr, fragment, line, kinds, say);
  });
}
