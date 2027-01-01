import * as Y from "yjs";
import type { Again, Id } from "./again.ts";

/** The notes about letters that were written again (`twins.ts`) are kept under this, one for each change. */
export const CUT = "cut:";
/** So many letters one author can write: Yjs counts them with 32 bits. */
export const LETTERS: number = 2 ** 32;

/** Letters that were taken from one place and written at another: these ones are copies of those. */
export interface Copy extends Id {
  readonly length: number;
  readonly of: Id;
}

/** Instead of an author, whose number takes nine bytes: the one in the name of the note, and the one of the copy before. */
const [OWN, LAST] = [-1, -2];
/** Instead of a place: right behind the copy before. */
const NEXT = -1;

/** The note about these letters, all written by `client`, in the order they were written: four numbers for each copy. */
export function noteOf(client: number, again: readonly Again[]): number[] {
  const note: number[] = [];
  let last: { readonly id: Id; readonly of: Id; readonly at: number } | null = null;
  for (const { id, of } of again) {
    const isSameAuthor: boolean = last?.of.client === of.client;
    const isNext: boolean = last !== null && last.id.clock + 1 === id.clock;
    if (last && isNext && isSameAuthor && last.of.clock + 1 === of.clock) {
      note[last.at] = (note[last.at] ?? 0) + 1;
      last = { id, of, at: last.at };
      continue;
    }
    const who: number = of.client === client ? OWN : isSameAuthor ? LAST : of.client;
    last = { id, of, at: note.push(isNext ? NEXT : id.clock, 1, who, of.clock) - 3 };
  }
  return note;
}

/**
 * A note as it is stored: where the copy begins, how long it is, and of which letter it is one. Anybody in the room can
 * write one, so nothing in it is believed: numbers that cannot be are left out, and a letter is a copy only once.
 */
export function copiesOf(key: string, note: unknown): readonly Copy[] | null {
  const client = Number(key.slice(CUT.length).split("-")[0]);
  if (!Array.isArray(note) || !note.every(Number.isSafeInteger) || !Number.isSafeInteger(client))
    return null;
  const out: Copy[] = [];
  let [from, end] = [client, -1];
  for (let i = 0; i + 3 < note.length; i += 4) {
    const [at = 0, length = 0, who = 0, was = 0] = note.slice(i, i + 4);
    const clock = at === NEXT ? end : at;
    end = clock + length;
    if (who !== LAST) from = who === OWN ? client : who;
    if (clock < 0 || was < 0 || from < 0 || length < 1) continue;
    if (clock + length > LETTERS || was + length > LETTERS) continue;
    out.push({ client, clock, length, of: { client: from, clock: was } });
  }
  return apart(out);
}

/** Those that share no letter with one that begins before them. */
function apart(copies: readonly Copy[]): readonly Copy[] {
  let end = 0;
  const twice = new Set<Copy>();
  for (const copy of [...copies].sort((a, b) => a.clock - b.clock)) {
    if (copy.clock < end) twice.add(copy);
    else end = copy.clock + copy.length;
  }
  return twice.size === 0 ? copies : copies.filter((copy) => !twice.has(copy));
}

export const isSame = (a: Pick<Copy, "of" | "length">, b: Pick<Copy, "of" | "length">): boolean =>
  a.of.client === b.of.client &&
  a.of.clock < b.of.clock + b.length &&
  b.of.clock < a.of.clock + a.length;

/** The letters of `a` that are letters of `b` as well. */
export function shared(a: Copy, b: Copy): readonly Copy[] {
  if (!isSame(a, b)) return [];
  const from = Math.max(a.of.clock, b.of.clock);
  const length = Math.min(a.of.clock + a.length, b.of.clock + b.length) - from;
  const clock = a.clock + from - a.of.clock;
  return [{ client: a.client, clock, length, of: { client: a.of.client, clock: from } }];
}

export const isSameNote = (a: readonly Copy[], b: readonly Copy[]): boolean =>
  a.length === b.length &&
  a.every(({ clock, length, of }, i) => {
    const other = b[i];
    return (
      other?.clock === clock &&
      other.length === length &&
      other.of.client === of.client &&
      other.of.clock === of.clock
    );
  });

export const isLetters = (struct: Y.Item | Y.GC): struct is Y.Item =>
  struct instanceof Y.Item && struct.content instanceof Y.ContentString;

/** The item with this letter, if it is still on the page. */
export function letterAt(doc: Y.Doc, { client, clock }: Id): Y.Item | null {
  if (Y.getState(doc.store, client) <= clock) return null;
  const item = Y.getItem(doc.store, Y.createID(client, clock));
  return isLetters(item) && !item.deleted ? item : null;
}

/** Letters in a row that are on the page. */
interface Stretch {
  readonly item: Y.Item;
  readonly from: number;
  readonly to: number;
}

/**
 * Those of these letters that are on the page. It goes over what the document has and not over the length that a note
 * claims: a note may claim a million letters that never were.
 */
export function* onPage(
  doc: Y.Doc,
  { client, clock, length }: Pick<Copy, "client" | "clock" | "length">,
): Generator<Stretch> {
  const end = Math.min(clock + length, Y.getState(doc.store, client));
  if (end <= clock) return;
  const structs = doc.store.clients.get(client) ?? [];
  for (let i = Y.findIndexSS(structs, clock); i < structs.length; i++) {
    const item = structs[i];
    if (!item || item.id.clock >= end) return;
    if (!isLetters(item) || item.deleted) continue;
    const from = Math.max(clock, item.id.clock);
    yield { item, from, to: Math.min(end, item.id.clock + item.length) };
  }
}

export const isAny = (doc: Y.Doc, copy: Copy): boolean => onPage(doc, copy).next().done !== true;

/** Copies that tell of the same letters, each of at least one that another one of them tells of too. */
export interface Group extends Pick<Copy, "of" | "length"> {
  readonly copies: readonly Copy[];
}

/** The groups of those that tell of a letter another one tells of too. What they are goes by the copies alone. */
export function overlapping(copies: readonly Copy[]): readonly Group[] {
  const all = [...copies].sort((a, b) => a.of.client - b.of.client || a.of.clock - b.of.clock);
  const groups: { of: Id; length: number; copies: Copy[] }[] = [];
  for (const copy of all) {
    const last = groups.at(-1);
    if (!last || !isSame(last, copy)) {
      groups.push({ of: copy.of, length: copy.length, copies: [copy] });
      continue;
    }
    last.copies.push(copy);
    last.length = Math.max(last.length, copy.of.clock + copy.length - last.of.clock);
  }
  return groups.filter((group) => group.copies.length > 1);
}

/** The line that these copies are in, `null` when they are gone. */
export function lineOf(doc: Y.Doc, copies: readonly Copy[]): Y.Item | null {
  for (const copy of copies)
    for (const { item } of onPage(doc, copy)) {
      const line = item.parent;
      const element = line instanceof Y.XmlText ? line._item?.parent : null;
      if (element instanceof Y.XmlElement) return element._item;
    }
  return null;
}
