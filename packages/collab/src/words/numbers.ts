import type { LetterIds } from "@satrain/core/engine";
import * as Y from "yjs";
import type { Again, Id, Say } from "./again.ts";
import { childrenOf } from "./blocks.ts";
import { plain } from "./letters.ts";
import { LETTERS } from "./notes.ts";
import type { createTwins } from "./twins.ts";

type EngineNode = Parameters<LetterIds["of"]>[0];

/** How often each of these numbers is there. */
function counted(ids: readonly number[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const id of ids) out.set(id, (out.get(id) ?? 0) + 1);
  return out;
}
/** Is there one left of this number? It is taken. */
function takeOne(from: Map<number, number>, id: number): boolean {
  const left = from.get(id) ?? 0;
  if (left > 0) from.set(id, left - 1);
  return left > 0;
}

/** The letters of a line as they are written in the shared document, and the things between them. */
function written(line: Y.XmlElement): readonly Id[] {
  return childrenOf(line).flatMap((child) => {
    if (child.deleted || !(child.content instanceof Y.ContentType)) return [];
    const { type } = child.content;
    return type instanceof Y.XmlText ? lettersIn(type) : idsOf(child);
  });
}

/** The letters of one text. */
export const lettersIn = (text: Y.XmlText): readonly Id[] =>
  childrenOf(text).flatMap((item) => (!item.deleted && item.countable ? idsOf(item) : []));

const idsOf = ({ id, length }: Y.Item): readonly Id[] =>
  Array.from({ length }, (_, i) => ({ client: id.client, clock: id.clock + i }));

/** The numbers of the letters of a shared page: the ids they were first written with. */
export function createNumbers({
  firstOf,
  forgotten,
  say,
}: Pick<ReturnType<typeof createTwins>, "firstOf" | "forgotten" | "say">): {
  /** A line that was made from the shared document. */
  read(ids: LetterIds, line: Y.XmlElement, node: EngineNode): void;
  /** Told which letters are written again. */
  readonly say: Say;
  /** Before a line is written: only the letters that went are taken out, and only those that came are put in. */
  align(ids: LetterIds, line: Y.XmlElement, node: EngineNode): void;
  /** Lines this editor has just written: what is new gets its number, and what is not is noted. */
  wrote(
    ids: LetterIds,
    lines: Iterable<readonly [Y.XmlElement, EngineNode]>,
    isNew: (id: Id) => boolean,
  ): void;
} {
  // An id has two parts of 32 bits, too much for one number: the authors are counted here, and stand before the letter.
  const authors: number[] = [];
  const places = new Map<number, number>();
  const numberOf = ({ client, clock }: Id): number => {
    let place = places.get(client);
    if (place === undefined) {
      place = authors.push(client) - 1;
      places.set(client, place);
    }
    return place * LETTERS + clock;
  };
  const idOf = (number: number): Id => ({
    client: authors[Math.floor(number / LETTERS)] ?? 0,
    clock: number % LETTERS,
  });
  /** The number of a letter today. */
  const firstIn = (ids: LetterIds): ((id: Id) => number) => {
    for (const { id, of } of forgotten()) ids.rename(numberOf(of), numberOf(id));
    return (id) => ids.now(numberOf(firstOf(id)));
  };
  return {
    say,
    read(ids, line, node) {
      const own = written(line);
      const first = firstIn(ids);
      if (own.length === node.content.size) ids.name(node, own.map(first));
    },
    align(ids, line, node) {
      if (!ids.has(node) || !node.isTextblock) return;
      // (With things between the letters there are several texts: those the library writes.)
      const [text, ...more] = line.toArray();
      if (!(text instanceof Y.XmlText) || more.length > 0) return;
      const words = node.textContent;
      if (words.length !== node.content.size) return;
      const there = written(line).map(firstIn(ids));
      const mine = ids.of(node);
      // Letters that nobody told this editor of are the ones that stand there: no reason to write them again.
      if (plain(text) === words && there.length === mine.length) {
        const known = new Set(mine);
        mine.forEach((id, i) => {
          const number = there[i];
          if (id < 0 && number !== undefined && !known.has(number)) ids.rename(id, number);
        });
      }
      rewrite(text, there, ids.of(node), words);
    },
    wrote(ids, lines, isNew) {
      const again: Again[] = [];
      const first = firstIn(ids);
      for (const [line, node] of lines) {
        const own = written(line);
        if (own.length !== node.content.size) continue;
        const text = node.textBetween(0, node.content.size, undefined, "\ufffc");
        const mine = ids.of(node);
        const there = own.map(first);
        // (Of two equal letters side by side, the shared document may take the other one for the new one.)
        // (By how often each is there: two copies of one line that were joined have every letter twice.)
        const [inPage, inDoc] = [counted(mine), counted(there)];
        const open = mine.flatMap((id, i) => (takeOne(inDoc, id) ? [] : [i]));
        there.forEach((id, i) => {
          if (takeOne(inPage, id)) return;
          const at = open.findIndex((j) => text[j] === text[i]);
          const number = mine[open[at] ?? -1];
          if (number === undefined) return;
          open.splice(at, 1);
          if (number < 0) {
            ids.rename(number, id);
            return;
          }
          const letter = own[i];
          // (Only a letter that is new here can be another one.)
          if (!letter || !isNew(letter)) return;
          again.push({ id: letter, of: idOf(number) });
          there[i] = number;
        });
        ids.name(node, there);
      }
      say(again.sort((a, b) => a.id.clock - b.id.clock));
    },
  };
}

/** Make the text what `words` is, letter by letter: those that both have in one order stay as they are. */
function rewrite(
  text: Y.XmlText,
  there: readonly number[],
  mine: readonly number[],
  words: string,
): void {
  const old = plain(text);
  if (old.length !== there.length) return;
  if (there.length === mine.length && old === words && there.every((id, i) => id === mine[i]))
    return;
  const places = new Map<number, number[]>();
  mine.forEach((id, i) => {
    const list = places.get(id);
    if (list) list.push(i);
    else places.set(id, [i]);
  });
  const mapped = there.map((id) => places.get(id)?.shift() ?? -1);
  const stays = inOrder(mapped);
  if (stays.length === there.length && stays.length === mine.length && old === words) return;
  const [inOld, inNew] = [there.map(() => false), mine.map(() => false)];
  for (const { at, to } of stays) if (old[at] === words[to]) [inOld[at], inNew[to]] = [true, true];
  // Yjs breaks a sign of two halves that is cut: both stay or both go.
  halves(old, inOld, (i) => {
    const to = mapped[i] ?? -1;
    if (to >= 0) inNew[to] = false;
  });
  halves(words, inNew, (i) => {
    const at = mapped.indexOf(i);
    if (at >= 0) inOld[at] = false;
  });
  for (let end = old.length; end > 0; ) {
    let from = end;
    while (from > 0 && !inOld[from - 1]) from--;
    if (from < end) text.delete(from, end - from);
    end = from - 1;
  }
  for (let i = 0; i < words.length; ) {
    const from = i;
    while (i < words.length && !inNew[i]) i++;
    if (i > from) text.insert(from, words.slice(from, i));
    i++;
  }
}

function halves(text: string, stays: boolean[], goes: (i: number) => void): void {
  for (let i = 1; i < text.length; i++) {
    if (!/[\uDC00-\uDFFF]/.test(text[i] ?? "") || !/[\uD800-\uDBFF]/.test(text[i - 1] ?? ""))
      continue;
    if (stays[i] === stays[i - 1]) continue;
    for (const at of [i - 1, i]) {
      if (stays[at]) goes(at);
      stays[at] = false;
    }
  }
}

/** The longest row of these numbers that grows (below zero is none): where each stands, and what it is. */
function inOrder(
  numbers: readonly number[],
): readonly { readonly at: number; readonly to: number }[] {
  const ends: number[] = [];
  const before = new Array<number>(numbers.length).fill(-1);
  numbers.forEach((to, at) => {
    if (to < 0) return;
    let [low, high] = [0, ends.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((numbers[ends[middle] ?? 0] ?? 0) < to) low = middle + 1;
      else high = middle;
    }
    before[at] = low > 0 ? (ends[low - 1] ?? -1) : -1;
    ends[low] = at;
  });
  const out: { at: number; to: number }[] = [];
  for (let at = ends.at(-1) ?? -1; at >= 0; at = before[at] ?? -1)
    out.push({ at, to: numbers[at] ?? 0 });
  return out.reverse();
}
