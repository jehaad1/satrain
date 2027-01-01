import * as Y from "yjs";
import { type Id, type Say, writeAgain } from "./again.ts";
import { childrenOf, type Kinds, typeOf, type Which } from "./blocks.ts";
import { copyOf } from "./copy-of.ts";

/** Stands in a text for each thing that is no letter. */
const THING = "\uFFFC";

/** Stands for a letter that went earlier. */
const GONE = "\0";

/** What is in a line. */
export interface Letters {
  readonly text: string;
  /** For each UTF-16 unit: is it one the copy cannot have, or may not have? */
  readonly keep: readonly boolean[];
  readonly ids: readonly Id[];
  /** A mention, a line break, a formula: a copy of each, by its place in `text`. */
  readonly things?: ReadonlyMap<number, Y.XmlElement>;
  /** Formats the copy cannot have, by their place in `text`: `null` is one that was taken off. */
  readonly formats?: ReadonlyMap<number, Formats>;
  /** All formats the letters have, for those that are written again. */
  readonly looks?: ReadonlyMap<number, Formats>;
}
export type Formats = Readonly<Record<string, unknown>>;

/**
 * Is this place inside a character of two units (an emoji)? Yjs replaces both halves of one that is cut, but only on
 * the screens where it is in one piece, and then people see different things for good.
 */
export const isInside = (text: string, at: number): boolean =>
  /[\uD800-\uDBFF]/.test(text[at - 1] ?? "") && /[\uDC00-\uDFFF]/.test(text[at] ?? "");

/** Both halves of a character stay or both go. */
function inPairs(text: string, keep: readonly boolean[]): readonly boolean[] {
  return keep.map(
    (kept, i) =>
      kept ||
      (isInside(text, i) && keep[i - 1] === true) ||
      (isInside(text, i + 1) && keep[i + 1] === true),
  );
}

/** Is one of these in the line? */
export const holds = ({ ids }: Letters, these: Which): boolean =>
  ids.some(({ client, clock }) => these(client, clock));

interface Run {
  readonly item: Y.Item;
  readonly text: string;
  readonly thing?: Y.XmlElement;
  readonly formats?: Formats;
  readonly look?: Formats;
}

/** The runs of letters that were there until this change, and the things between them. */
function* runsOf(line: Y.XmlElement, which: Which, was: Was): Generator<Run> {
  for (const child of childrenOf(line)) {
    const type = typeOf(child);
    if (type instanceof Y.XmlElement && was(child)) yield { item: child, text: THING, thing: type };
    if (!(type instanceof Y.XmlText)) continue;
    // What the letters look like, and what they would without the formats that nobody else has seen.
    const [all, seen] = [new Map<string, unknown>(), new Map<string, unknown>()];
    for (const item of childrenOf(type).filter(was)) {
      const { content, id } = item;
      if (content instanceof Y.ContentFormat) {
        all.set(content.key, content.value);
        if (!which(id.client, id.clock)) seen.set(content.key, content.value);
      } else if (content instanceof Y.ContentString) {
        const own = [...all].filter(([key, value]) => (seen.get(key) ?? null) !== value);
        const formats = own.length > 0 ? { formats: Object.fromEntries(own) } : {};
        yield { item, text: content.str, look: Object.fromEntries(all), ...formats };
      } else if (content instanceof Y.ContentDeleted)
        // Which letters these were is not known any more, but each still has its number.
        yield { item, text: GONE.repeat(content.len) };
    }
  }
}

/** Was this item in the line? */
type Was = (item: Y.Item) => boolean;
const until =
  (tr: Y.Transaction): Was =>
  (item) =>
    !item.deleted || Y.isDeleted(tr.deleteSet, item.id);

/**
 * The same with the letters that had gone before and are somewhere else now: when a line lost its words to another one
 * first and went afterwards, those still say where that is.
 */
export function lettersEver(
  tr: Y.Transaction,
  line: Y.XmlElement,
  which: Which,
  whereNow: (id: Id) => Id | null,
  was: Was = until(tr),
): Letters {
  const isElsewhere = ({ id, length, countable }: Y.Item): boolean =>
    countable &&
    Array.from({ length }, (_, i) => i).some(
      (i) => whereNow({ client: id.client, clock: id.clock + i }) !== null,
    );
  return lettersOf(
    tr,
    line,
    (client, clock) => which(client, clock) && whereNow({ client, clock }) === null,
    (item) => was(item) || isElsewhere(item),
  );
}

/** What was in this line until this change, or what `was` says was in it. */
export function lettersOf(
  tr: Y.Transaction,
  line: Y.XmlElement,
  which: Which,
  was: Was = until(tr),
): Letters {
  let text = "";
  const keep: boolean[] = [];
  const ids: Id[] = [];
  const things = new Map<number, Y.XmlElement>();
  const formats = new Map<number, Formats>();
  const looks = new Map<number, Formats>();
  for (const run of runsOf(line, which, was)) {
    if (run.thing) things.set(text.length, copyOf(tr, run.thing, [], run.thing.nodeName, was));
    text += run.text;
    const { client, clock } = run.item.id;
    for (let i = 0; i < run.text.length; i++) {
      if (run.formats) formats.set(ids.length, run.formats);
      if (run.look) looks.set(ids.length, run.look);
      keep.push(which(client, clock + i));
      ids.push({ client, clock: clock + i });
    }
  }
  return { text, keep: inPairs(text, keep), ids, things, formats, looks };
}

/**
 * Write into the copy what it does not have, each run of letters as one piece: beside what somebody else wrote there,
 * never between its letters. When it is not known what was seen, a run may be there already.
 */
export function putBack(
  copy: Y.XmlElement,
  letters: Letters,
  known: boolean,
  say: Say,
  kinds?: Kinds,
): void {
  if (letters.keep.includes(true)) lettersBack(copy, letters, known, say, kinds);
  if (letters.formats?.size) formatsBack(copy, letters, kinds);
}

/** Letters that are in the copy get the formats it lacks. */
function formatsBack(
  copy: Y.XmlElement,
  { text, formats = new Map() }: Letters,
  kinds?: Kinds,
): void {
  const there = plainLine(copy);
  const { behind } = places(text, there);
  const absent = missing(text, there);
  for (const [i, format] of formats) {
    if (
      absent[i] ||
      !Object.keys(format).every((name) => kinds?.allows(copy.nodeName, name) !== false)
    )
      continue;
    const at = behind(i + 1);
    const [into, offset] = textAt(copy, at);
    if (offset <= 0) continue;
    // A character of two units is formatted whole (`isInside`).
    const first = offset - (isInside(there, at - 1) ? 2 : 1);
    const end = offset + (isInside(there, at) ? 1 : 0);
    into.format(first, end - first, format);
  }
}

function lettersBack(
  copy: Y.XmlElement,
  letters: Letters,
  known: boolean,
  say: Say,
  kinds?: Kinds,
): void {
  const { text, keep } = letters;
  const there = plainLine(copy);
  const absent = known ? null : missing(text, there);
  const goes = absent ? keep.map((kept, i) => kept && absent[i] === true) : keep;
  const { place: placeOf } = places(
    text
      .split("")
      .filter((_, i) => !goes[i])
      .join(""),
    there,
  );
  let shift = 0;
  let at = 0;
  for (let i = 0; i < text.length; ) {
    if (!goes[i]) {
      i++;
      at++;
      continue;
    }
    const from = i;
    while (i < text.length && goes[i]) i++;
    let place = placeOf(at);
    if (isInside(there, place)) place++;
    shift += writeIn(copy, place + shift, letters, from, i, say, kinds);
  }
}

/** Write a piece of these letters, and the things in it, at this place of a line. Returns how much longer that made it. */
export function writeIn(
  line: Y.XmlElement,
  place: number,
  { text, ids, things, looks }: Letters,
  from: number,
  to: number,
  say: Say,
  kinds?: Kinds,
): number {
  let at = place;
  for (let i = from; i < to; ) {
    const thing = things?.get(i);
    if (thing && kinds?.holds(line.nodeName, thing.nodeName) === false) {
      // Code has no mention in it: the name stays.
      const words = kinds.wordsOf(thing);
      const [into, offset] = textAt(line, at);
      if (words) into.insert(offset, words);
      at += words.length;
      i++;
      continue;
    }
    if (thing) {
      line.insert(openAt(line, at, say), [thing]);
      at++;
      i++;
      continue;
    }
    const start = i;
    const look = looks?.get(i);
    // (Letters of one run share one look. Never between the halves of a character of two units.)
    while (i < to && !things?.has(i) && (looks?.get(i) === look || isInside(text, i))) i++;
    const [into, offset] = textAt(line, at);
    const words = text.slice(start, i);
    const fits = look && allowed(look, line.nodeName, kinds);
    writeAgain(line.doc, ids.slice(start, i), say, () => into.insert(offset, words, fits));
    at += words.length;
  }
  return at - place;
}

/** The formats that letters in such a line may have. */
export const allowed = (formats: Formats, line: string, kinds?: Kinds): Formats =>
  Object.fromEntries(
    Object.entries(formats).filter(
      ([name, value]) => value !== null && kinds?.allows(line, name) !== false,
    ),
  );

const lengthOf = (child: unknown): number => (child instanceof Y.XmlText ? child.length : 1);

/** Where this text begins in its line. */
export function startOf(line: Y.XmlElement, text: Y.XmlText): number {
  let at = 0;
  for (const child of line.toArray()) {
    if (child === text) break;
    at += lengthOf(child);
  }
  return at;
}

/** The text that has this place of the line in it or at its end, a new one where there is none. */
function textAt(line: Y.XmlElement, at: number): readonly [Y.XmlText, number] {
  let start = 0;
  let index = 0;
  let next: Y.XmlText | null = null;
  for (const child of line.toArray()) {
    const end = start + lengthOf(child);
    if (child instanceof Y.XmlText && at <= end) {
      if (at > start || at === 0) return [child, at - start];
      next = child;
    }
    if (at <= start) break;
    start = end;
    index++;
  }
  if (next) return [next, 0];
  const text = new Y.XmlText();
  line.insert(index, [text]);
  return [text, 0];
}

/** The number of the child before which a thing at this place goes. A text it is in the middle of becomes two. */
function openAt(line: Y.XmlElement, at: number, say: Say): number {
  let start = 0;
  let index = 0;
  for (const child of line.toArray()) {
    if (at <= start) return index;
    const end = start + lengthOf(child);
    index++;
    if (child instanceof Y.XmlText && at < end) {
      const offset = at - start;
      const ids = idsIn(child).slice(offset);
      const rest = new Y.XmlText();
      const delta = child.toDelta() as { insert: string; attributes?: object }[]; // as-ok: text only
      let left = offset;
      const tail = delta.flatMap((op) => {
        const cut = op.insert.slice(left);
        left = Math.max(0, left - op.insert.length);
        return cut ? [{ ...op, insert: cut }] : [];
      });
      writeAgain(line.doc, ids, say, () => {
        line.insert(index, [rest]);
        rest.applyDelta(tail);
      });
      child.delete(offset, child.length - offset);
      return index;
    }
    start = end;
  }
  return index;
}

/** The numbers of the letters that are in this text now. */
function idsIn(text: Y.XmlText): readonly Id[] {
  return childrenOf(text).flatMap(({ id, content, deleted }) =>
    deleted || !(content instanceof Y.ContentString)
      ? []
      : Array.from(content.str.split(""), (_, i) => ({ client: id.client, clock: id.clock + i })),
  );
}

/** A line as text, with one sign for each thing that is not a letter, so that places can be counted in it. */
export const plainLine = (line: Y.XmlElement): string =>
  line
    .toArray()
    .map((child) => (child instanceof Y.XmlText ? plain(child) : THING))
    .join("");

/** The same for one text of a line. */
export function plain(text: Y.XmlText): string {
  return (text.toDelta() as { insert: unknown }[]) // as-ok: Yjs delta
    .map((op) => (typeof op.insert === "string" ? op.insert : THING))
    .join("");
}

interface Places {
  /** Where a place between the letters of `was` is in `is`; its end is the end, whatever is new there. */
  readonly place: (at: number) => number;
  /** The same, but always right behind the last letter before it that both have. */
  readonly behind: (at: number) => number;
  /** Do both end with the same letter? */
  readonly sameEnd: boolean;
}

function places(was: string, is: string): Places {
  let start = 0;
  while (start < was.length && start < is.length && was[start] === is[start]) start++;
  let end = 0;
  while (
    end < was.length - start &&
    end < is.length - start &&
    was.at(-1 - end) === is.at(-1 - end)
  )
    end++;
  const a = was.slice(start, was.length - end);
  const b = is.slice(start, is.length - end);
  const inside = a === "" || b === "" ? null : aligned(a, b);
  const between = (at: number): number => start + (inside?.[at - start] ?? 0);
  const behindEnd = (at: number): number => is.length - (was.length - at);
  return {
    place: (at) => (at <= start ? at : at >= was.length - end ? behindEnd(at) : between(at)),
    behind: (at) => (at <= start ? at : at > was.length - end ? behindEnd(at) : between(at)),
    sameEnd: end > 0,
  };
}

/** A match shorter than this between two that are missing is chance; one of this length if those letters are elsewhere too. */
const TELLING = 3;

const isChance = (part: string, ...texts: readonly string[]): boolean =>
  !part.includes(THING) &&
  (part.length < TELLING ||
    (part.length === TELLING &&
      texts.some((text) => text.indexOf(part) !== text.lastIndexOf(part))));

/** For each letter of `was`: does `is` not have it? */
export function missing(was: string, is: string): readonly boolean[] {
  const { place, behind, sameEnd } = places(was, is);
  const out = Array.from(was, () => false);
  for (let i = 0; i < was.length; i++) {
    const at = behind(i + 1);
    out[i] = at === behind(i) || is[at - 1] !== was[i];
  }
  for (let i = 1; i < out.length; ) {
    if (out[i] || !out[i - 1]) {
      i++;
      continue;
    }
    let end = i;
    while (end < out.length && !out[end]) end++;
    if ((end < out.length || !sameEnd) && isChance(was.slice(i, end), was, is))
      out.fill(true, i, end);
    i = end;
  }
  // Both wrote after the same space: each word needs one.
  for (let i = 1; i < out.length; i++) {
    if (!out[i] || out[i - 1] || !/\s/.test(was[i - 1] ?? "")) continue;
    let end = i;
    while (out[end]) end++;
    if (!/\s/.test(was[end - 1] ?? "") && /\S/.test(is[place(i)] ?? "")) out[i - 1] = true;
  }
  return inPairs(was, out);
}

/** For each place in `a`: behind which letter of `b` it is (longest common part; the start when both are long). */
function aligned(a: string, b: string): readonly number[] | null {
  if (a.length * b.length > 1_000_000) return null;
  const width = b.length + 1;
  const best = new Uint32Array((a.length + 1) * width);
  const get = (i: number, j: number): number => best[i * width + j] ?? 0;
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      best[i * width + j] =
        a[i] === b[j] ? get(i + 1, j + 1) + 1 : Math.max(get(i + 1, j), get(i, j + 1));
  const out = [0];
  for (let i = 0, j = 0; i < a.length; i++) {
    while (j < b.length && a[i] !== b[j] && get(i, j + 1) > get(i + 1, j)) j++;
    if (j < b.length && a[i] === b[j]) j++;
    out.push(j);
  }
  return out;
}
