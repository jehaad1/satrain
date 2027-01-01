import { Mapping, type ProseNode, type ReplaceStep, type Transaction } from "../kernel/index.ts";
import { renumber, writtenAgain } from "./as-before.ts";
import { grownIn } from "./grown.ts";
import type { LetterIds } from "./letter-ids.ts";
import { inRuns, longest, matches, runs } from "./letters.ts";
import { idOf, lettersOf, lineId, type Range } from "./ranges.ts";

/** Letters of one line in a row, with their numbers. */
export interface Letters {
  /** What the line goes by. */
  readonly line: string | null;
  readonly text: string;
  /** `null`: this one is no part of it, and only shows where the others were. */
  readonly ids: readonly (number | null)[];
}

/** What one change did to the letters and the blocks. */
export interface Delta {
  readonly wrote: readonly number[];
  readonly took: readonly Letters[];
  /** Blocks by their id. */
  readonly made: readonly string[];
  readonly removed: readonly string[];
  /** Letters that got another format. */
  readonly marked: readonly number[];
  /** Of an undo: letters it would have taken, if somebody had not taken them away before. */
  readonly away?: readonly number[];
  /** Things that became words (a mention in a line that is code now): the number of the thing, and of its other letters. */
  readonly grew?: ReadonlyMap<number, readonly number[]>;
}

/** A line of text in a page, and where its first letter is. */
export interface Place {
  readonly node: ProseNode;
  readonly start: number;
  readonly line: string | null;
}

/** What a change touched: places in the page before, and in the page after it. */
export interface Touched {
  readonly old: readonly Range[];
  readonly now: readonly Range[];
}

/** Also what a change does without moving anything (a format, an attribute), unlike the ranges of a mapping. */
export function touched(tr: Transaction): Touched {
  const old: Range[] = [];
  const now: Range[] = [];
  const { maps } = tr.mapping;
  maps.forEach((map, i) => {
    const earlier = maps.slice(0, i).reverse();
    const back = (pos: number, side: number): number =>
      earlier.reduce((at, one) => one.invert().map(at, side), pos);
    const rest = new Mapping(maps.slice(i + 1));
    let moves = false;
    map.forEach((from, to, start, end) => {
      moves = true;
      old.push({ from: back(from, -1), to: back(to, 1) });
      now.push({ from: rest.map(start, -1), to: rest.map(end, 1) });
    });
    if (moves) return;
    const step = tr.steps[i] as { from?: number; to?: number; pos?: number }; // as-ok: which kinds have them
    const from = step.from ?? step.pos;
    if (from === undefined) return;
    const to = step.to ?? from + 1;
    old.push({ from: back(from, -1), to: back(to, 1) });
    now.push({ from: rest.map(from, -1), to: rest.map(to, 1) });
  });
  return { old, now };
}

/** The lines that these ranges touch, in the order of the page. */
export function linesAt(doc: ProseNode, ranges: readonly Range[]): readonly Place[] {
  const out = new Map<number, Place>();
  for (const { from, to } of ranges)
    doc.nodesBetween(Math.max(0, from - 1), Math.min(doc.content.size, to + 1), (node, pos) => {
      if (!node.isTextblock) return true;
      if (!out.has(pos)) out.set(pos, { node, start: pos + 1, line: lineId(doc.resolve(pos + 1)) });
      return false;
    });
  return [...out.values()].sort((a, b) => a.start - b.start);
}

function blocksAt(doc: ProseNode, ranges: readonly Range[]): ReadonlySet<string> {
  const out = new Set<string>();
  for (const { from, to } of ranges)
    doc.nodesBetween(from, Math.min(doc.content.size, to), (node) => {
      const id = idOf(node);
      if (id !== null) out.add(id);
      return !node.isTextblock;
    });
  return out;
}

const textOf = (node: ProseNode): string => lettersOf(node, 0, node.content.size);

const isEmpty = (ids: readonly (number | null)[]): boolean => ids.every((id) => id === null);

/** So many letters in a row are the same words, and no accident. */
export const SURE = 3;

/**
 * Give the letters of the page after `tr` their numbers: a letter that the change left where it is, or took from one
 * place and wrote at another, keeps its own. What is matched by its letters is matched within this one change, and never
 * again later. `back`: letters that are no more on the page and that this change may bring back (an undo, or somebody's
 * undo, and that one only into the line they were in).
 */
export function follow(
  ids: LetterIds,
  tr: Transaction,
  back: readonly Letters[] = [],
  /** Everything it wrote was there before: an undo writes no new words. */
  sure: boolean = back.length > 0,
  /** What is in `back` goes only into the line it was in. */
  home?: boolean,
  /** What an undo takes away: what it writes is sooner one of `back` than one of these, however alike. */
  taken?: ReadonlySet<number>,
): Delta {
  const before = tr.before;
  const { old, now } = touched(tr);
  const was = linesAt(before, old);
  const is = linesAt(tr.doc, now);
  renumber(ids, was, is, taken);
  const todo = is.filter(({ node }) => !ids.has(node));
  const found = new Map(
    todo.map((place) => [place, new Array<number | null>(place.node.content.size).fill(null)]),
  );
  const lineAt = (pos: number): Place | undefined => {
    let [low, high] = [0, todo.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((todo[middle]?.start ?? 0) <= pos) low = middle + 1;
      else high = middle;
    }
    const place = todo[low - 1];
    return place && pos < place.start + place.node.content.size ? place : undefined;
  };
  // What is where it was, and what went.
  const there = new Set<number>();
  for (const place of is) if (!found.has(place)) for (const id of ids.of(place.node)) there.add(id);
  const gone: Gone[] = [];
  const again = writtenAgain(tr, { old, now });
  const anew: number[] = [];
  const goes: ReadonlySet<number | null> | undefined = back.every((one) => isEmpty(one.ids))
    ? undefined
    : taken;
  const last: Gone[] = [];
  for (const { node, start, line } of was) {
    const own = ids.of(node);
    const text = textOf(node);
    const left: (number | null)[] = [...own];
    own.forEach((id, i) => {
      if (there.has(id)) left[i] = null;
      const same = goes?.has(id) ? null : again(start + i);
      if (same !== null) anew.push(id);
      const { pos: moved, deletedAfter } = tr.mapping.mapResult(start + i, 1);
      if (deletedAfter && same === null) return;
      const pos = same ?? moved;
      const place = lineAt(pos);
      const row = place && found.get(place);
      if (place && row) {
        row[pos - place.start] = id;
        there.add(id);
      }
      left[i] = null;
    });
    if (isEmpty(left)) continue;
    const whole = !left.includes(null);
    const part = (isLast: boolean): Gone => ({
      ...{ line, text, whole },
      ids: left.map((id) => (isLast === (goes?.has(id) === true) ? id : null)),
    });
    gone.push(part(false));
    if (goes) last.push(part(true));
  }
  for (const { line, text, ids: all } of back)
    gone.push({
      line,
      text,
      ids: all.map((id) => (id === null || there.has(id) ? null : id)),
      // (In a line that stayed, one or two letters may as well be typed anew.)
      whole: !all.includes(null) && !was.some((place) => place.line === line),
      home: home ?? !sure,
    });
  gone.push(...last);

  inTheirPlace(found, gone, tr);
  inSameLine(found, gone, sure);
  inOtherLines(found, gone, sure ? 1 : SURE);
  for (const [{ node }, row] of found)
    ids.name(
      node,
      row.map((id) => id ?? ids.fresh()),
    );
  const delta = difference(ids, tr, { was, is }, { old, now });
  // (Only their format can be another one.)
  const marked = anew.length > 0 ? [...delta.marked, ...anew] : delta.marked;
  return { ...delta, marked, grew: grownIn(ids, tr, was) };
}

/** Letters of a line that went, for as long as nobody has found them again. */
interface Gone {
  readonly line: string | null;
  readonly text: string;
  readonly ids: (number | null)[];
  /** Nothing of the line stayed where it was. */
  readonly whole: boolean;
  /** They went earlier: only for the line they were in, and for a line written anew only when it is as it was. */
  readonly home?: boolean;
}

function take(from: Gone, i: number, row: (number | null)[], j: number): void {
  row[j] = from.ids[i] ?? null;
  from.ids[i] = null;
}

/**
 * Words of a line were found in another one, so the letters around them went there too, in their order: also one alone,
 * with something new behind it.
 */
function takeAround(
  from: Gone,
  { i, j, length }: { readonly i: number; readonly j: number; readonly length: number },
  row: (number | null)[],
  text: string,
): void {
  const lost = holes(from.text, from.ids, true);
  const free = holes(text, row);
  const parts = [
    { a: 0, b: 0, match: matches(lost.slice(0, i), free.slice(0, j)) },
    {
      a: i + length,
      b: j + length,
      match: matches(lost.slice(i + length), free.slice(j + length)),
    },
  ];
  for (const { a, b, match } of parts)
    match.forEach((to, at) => {
      if (to >= 0) take(from, a + at, row, b + to);
    });
}

/** Lines without numbers, and what was found for each of their letters. */
type Found = ReadonlyMap<Place, (number | null)[]>;

/**
 * Letters that a change says or shows to be old ones, however few. An undo that takes a piece away writes the letters of
 * others in it again, and marks that step as one that writes nothing new (`wordsBack`). And what went earlier with the
 * border of a block comes back with it: nobody types that.
 */
function inTheirPlace(found: Found, gone: readonly Gone[], tr: Transaction): void {
  tr.steps.forEach((step, i) => {
    const {
      structure,
      from: at,
      slice,
    } = step as Partial<Pick<ReplaceStep, "from" | "slice">> & { structure?: boolean }; // as-ok: which kinds have them
    const first = slice?.content.firstChild;
    if (at === undefined || !first || (first.isInline && !structure)) return;
    const rest = tr.mapping.slice(i + 1);
    const [start, end] = [rest.map(at, 1), rest.map(at + slice.size, -1)];
    const isIn = (place: Place, j: number): boolean =>
      place.start + j >= start && place.start + j < end;
    for (const [place, row] of found) {
      const text = textOf(place.node);
      const open = row.map((id, j) => (id === null && isIn(place, j) ? null : 0));
      const near = gone.filter(({ line }) => line === place.line);
      // (A redo may join two lines again, and write into one of them what somebody else had put in the other.)
      const all = first.isInline ? [...near, ...gone.filter((one) => !near.includes(one))] : near;
      const parts: (() => void)[] = [];
      for (const from of all) {
        if (!open.includes(null)) break;
        if (from.home && first.isInline) continue;
        const match = matches(holes(from.text, from.ids, true), holes(text, open));
        const count = open.filter((id) => id === null).length;
        // (From another line all of it, or it is something else that looks alike.)
        if (from.line !== place.line && match.filter((to) => to >= 0).length < count) continue;
        match.forEach((to, k) => {
          if (to < 0) return;
          open[to] = 0;
          parts.push(() => void take(from, k, row, to));
        });
      }
      // With the border all of it comes back, some that went earlier and some that this change writes again, or nothing.
      if (first.isInline || !open.includes(null)) for (const put of parts) put();
    }
  });
}

/** First the same line, letter by letter when it was written anew, and otherwise only words. */
function inSameLine(found: Found, gone: readonly Gone[], sure: boolean): void {
  for (const [place, row] of found) {
    if (place.line === null || !row.includes(null)) continue;
    const text = textOf(place.node);
    for (const from of gone) {
      if (from.line !== place.line) continue;
      const isAsItWas = !from.home || from.text === text;
      const anew = sure || (from.whole && isAsItWas && isEmpty(row));
      const free = holes(text, row);
      const lost = holes(from.text, from.ids, true);
      runs(matches(lost, free)).forEach(({ at, to, length }) => {
        if (!anew && length < SURE) return;
        for (let k = 0; k < length; k++)
          if (row[to + k] === null && from.ids[at + k] != null) take(from, at + k, row, to + k);
      });
    }
  }
}

/** So many comparisons of two letters are quick. With more, only long rows of letters are looked for in other lines. */
const QUICK = 1_000_000;
/** Such a row, and how many places with the same one are tried. */
const [ROW, PLACES] = [8, 8];

/** Then words that went from one line to another. */
function inOtherLines(found: Found, gone: readonly Gone[], enough: number): void {
  const others = gone.filter(({ home }) => !home);
  const isQuick = (): boolean => {
    let [open, lost] = [0, 0];
    for (const row of found.values()) if (row.includes(null)) open += row.length;
    for (const { ids } of others) if (!isEmpty(ids)) lost += ids.length;
    return open * lost <= QUICK;
  };
  if (!isQuick()) {
    wholeLines(found, others);
    if (!isQuick()) longRows(found, others);
    if (!isQuick()) return;
  }
  anyRow(found, others, enough);
}

/** Lines that are somewhere else as they were. */
function wholeLines(found: Found, gone: readonly Gone[]): void {
  const byText = new Map<string, Gone[]>();
  for (const from of gone)
    if (from.whole && !from.ids.includes(null))
      byText.set(from.text, [...(byText.get(from.text) ?? []), from]);
  for (const [place, row] of found) {
    if (!isEmpty(row)) continue;
    const from = byText.get(textOf(place.node))?.shift();
    if (from) row.forEach((_, i) => void take(from, i, row, i));
  }
}

interface Row {
  readonly from: Gone;
  readonly i: number;
  readonly length: number;
}

/** How many letters in a row are the same from here on, and free in both. */
function sameFrom(
  from: Gone,
  i: number,
  row: readonly (number | null)[],
  j: number,
  text: string,
): number {
  let length = 0;
  while (
    j + length < text.length &&
    from.text[i + length] === text[j + length] &&
    from.ids[i + length] != null &&
    row[j + length] === null
  )
    length++;
  return length;
}

/** Rows of many letters, found through a list of all of them: the time grows with the text and not with its square. */
function longRows(found: Found, gone: readonly Gone[]): void {
  const at = new Map<string, { readonly from: Gone; readonly i: number }[]>();
  for (const from of gone)
    for (let i = 0; i + ROW <= from.text.length; i++) {
      const row = from.text.slice(i, i + ROW);
      const all = at.get(row);
      if (!all) at.set(row, [{ from, i }]);
      else if (all.length < PLACES) all.push({ from, i });
    }
  for (const [place, row] of found) {
    const text = textOf(place.node);
    for (let j = 0; j + ROW <= text.length; j++) {
      let best: Row | null = null;
      for (const one of at.get(text.slice(j, j + ROW)) ?? []) {
        const length = sameFrom(one.from, one.i, row, j, text);
        if (length >= ROW && length > (best?.length ?? 0)) best = { ...one, length };
      }
      if (!best) continue;
      for (let k = 0; k < best.length; k++) take(best.from, best.i + k, row, j + k);
      j += best.length - 1;
    }
  }
}

/** The longest row first. Fewer letters than `enough` are chance, unless they are a whole line. */
function anyRow(found: Found, gone: readonly Gone[], enough: number): void {
  for (const [place, row] of found) {
    const text = textOf(place.node);
    for (let tries = 0; row.includes(null) && tries < 50; tries++) {
      let best = { length: 0, i: 0, j: 0, from: gone[0] };
      for (const from of gone) {
        const all = from.whole && from.text === text;
        const one = longest(
          from.text,
          (i) => from.ids[i] != null,
          text,
          (j) => row[j] === null,
        );
        if (one.length > best.length && (all || one.length >= enough)) best = { ...one, from };
      }
      if (best.length === 0 || !best.from) break;
      for (let k = 0; k < best.length; k++) take(best.from, best.i + k, row, best.j + k);
      if (best.length >= SURE) takeAround(best.from, best, row, text);
    }
    // A short line that was joined to others: all of it is there, and nothing else is open in that place.
    for (const { from: at, to } of inRuns(row.flatMap((id, i) => (id === null ? [i] : [])))) {
      const words = text.slice(at, to);
      const from = gone.find((one) => one.whole && one.text === words && !one.ids.includes(null));
      if (from) for (let k = 0; k < words.length; k++) take(from, k, row, at + k);
    }
  }
}

/** The text with a sign that is in no page where a letter has found its number (or, `taken`, has given it). */
const holes = (text: string, ids: readonly (number | null)[], taken = false): string =>
  text
    .split("")
    .map((letter, i) => ((ids[i] === null) === taken ? (taken ? "\u0001" : "\u0002") : letter))
    .join("");

function difference(
  ids: LetterIds,
  tr: Transaction,
  { was, is }: { readonly was: readonly Place[]; readonly is: readonly Place[] },
  { old, now }: Touched,
): Delta {
  const before = new Set(was.flatMap(({ node }) => ids.of(node)));
  const after = new Set(is.flatMap(({ node }) => ids.of(node)));
  const [blocks, left] = [blocksAt(tr.before, old), blocksAt(tr.doc, now)];
  return {
    wrote: [...after].filter((id) => !before.has(id)),
    took: was.flatMap(({ node, line }) => {
      const own = ids.of(node);
      return own.some((id) => !after.has(id))
        ? [{ line, text: textOf(node), ids: own.map((id) => (after.has(id) ? null : id)) }]
        : [];
    }),
    made: [...left].filter((id) => !blocks.has(id)),
    removed: [...blocks].filter((id) => !left.has(id)),
    marked: markedIn(ids, tr),
  };
}

function markedIn(ids: LetterIds, tr: Transaction): readonly number[] {
  const out: number[] = [];
  tr.steps.forEach((step, i) => {
    const { from, to, mark } = step as { from?: number; to?: number; mark?: unknown }; // as-ok: which kinds have them
    if (mark === undefined || from === undefined || to === undefined) return;
    const rest = tr.mapping.slice(i + 1);
    const [start, end] = [rest.map(from, 1), rest.map(to, -1)];
    for (const place of linesAt(tr.doc, [{ from: start, to: end }]))
      ids.of(place.node).forEach((id, at) => {
        if (place.start + at >= start && place.start + at < end) out.push(id);
      });
  });
  return out;
}
