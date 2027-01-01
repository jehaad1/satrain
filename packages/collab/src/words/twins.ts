import * as Y from "yjs";
import type { Again, Id, Say } from "./again.ts";
import { childrenOf, nameOf, type Which } from "./blocks.ts";
import {
  type Copy,
  CUT,
  copiesOf,
  isAny,
  isSame,
  isSameNote,
  letterAt,
  lineOf,
  noteOf,
  onPage,
  overlapping,
  shared,
} from "./notes.ts";
import { letters } from "./runs.ts";
import { nameOfLetter, type Twice } from "./twice.ts";

/** A change that takes more lines than this somewhere else is no Enter. */
const MANY = 200;
/**
 * With more notes than this, or more copies in them (each takes about ten bytes), those about letters that are gone go.
 * With twice as many the oldest go as well, although their letters are on the page (`forgotten`).
 */
const [NOTES, COPIES] = [500, 4000];

/** About so many letters that I took away because they were there twice are remembered. */
const TWICE = 10_000;

/** So many of those who moved something are in the note of a delete. */
const MOVERS = 16;

/** A letter on the page. */
interface Letter extends Id {
  readonly item: Y.Item;
}

/**
 * Yjs has no "move" for letters either: Enter in the middle of a line takes its end away and writes it again in the
 * next one. Two people who do that in one line at the same moment both write its end, and it was there twice. So the
 * change says which letters it wrote again (`note`), and when two copies of one letter meet, the last one on the page
 * stays: both breaks are there, and every word once. The new line with more of the old one comes first, or what I wrote
 * behind my break would stand before the words it follows. Of two in one text it is the first: two people brought the same
 * words back, and whoever wrote on stands behind the first ones (`isWrittenIn`). `deleting` is told what goes.
 */
export function createTwins(
  doc: Y.Doc,
  meta: Y.Map<unknown>,
  deleting: (elements: readonly Y.XmlElement[]) => void = () => undefined,
): {
  /** At the end of a change of this editor: what did it write somewhere else? */
  note(tr: Y.Transaction): void;
  /** These letters of mine are those ones, written again. */
  readonly say: Say;
  /** The letter that this one was at first. */
  firstOf(id: Id): Id;
  /**
   * Letters on the page whose note went since this was asked last: each goes by its own id from now on (`id`), and not
   * by the one it had (`of`). Whoever remembers the old one, as the steps of an undo do, has to be told.
   */
  forgotten(): readonly Again[];
  /** Where a letter that is gone was written again: that one, or `null`. */
  whereNow(id: Id): Id | null;
  /** The letter as it was at first, and each time it was written again, the last one behind the others. */
  copiesOf(id: Id): readonly Id[];
  /** Who wrote letters again somewhere else, the last of them. */
  movers(): ReadonlySet<number>;
  /** Before a change is shown: read what it says. Gives back which letters were written again somewhere else. */
  hear(tr: Y.Transaction): Which;
  /** The copies that the change heard last has told of. */
  heard(): readonly Copy[];
  /** Did what was heard bring letters that are there already? */
  brings(): boolean;
  /** One of each goes. */
  join(tr: Y.Transaction): void;
  /** What I took away so. */
  readonly twice: Twice;
} {
  const me = doc.clientID;
  const copies = new Map<string, readonly Copy[]>();
  /** Notes that came from outside and were not looked at yet. */
  const news = new Set<string>();
  /** Those of them that cannot be decided yet. */
  const waiting = new Set<string>();
  const looked = (): void => {
    news.clear();
    for (const key of waiting) news.add(key);
    waiting.clear();
  };
  const twice = new Map<string, string | null>();
  let told: Copy[] = [];
  /** Copies whose note went. */
  let forgot: Copy[] = [];
  /** The copies that each author wrote, in the order they were written; made when it is asked for. */
  let byAuthor: Map<number, Copy[]> | null = null;
  const read = (key: string): void => {
    const found = copiesOf(key, meta.get(key));
    const was = copies.get(key) ?? [];
    // (The name of a note that went may be the one of another now.)
    if (!found || !isSameNote(was, found)) forgot.push(...was);
    if (found) copies.set(key, found);
    else copies.delete(key);
    byAuthor = null;
  };
  for (const key of meta.keys()) if (key.startsWith(CUT)) read(key);

  const authors = (): ReadonlyMap<number, readonly Copy[]> => {
    if (byAuthor) return byAuthor;
    byAuthor = new Map();
    for (const copy of [...copies.values()].flat()) {
      const own = byAuthor.get(copy.client);
      if (own) own.push(copy);
      else byAuthor.set(copy.client, [copy]);
    }
    for (const own of byAuthor.values()) own.sort((a, b) => a.clock - b.clock);
    return byAuthor;
  };
  /** The letter that this one was at first. */
  const firstOf = (id: Id): Id => {
    const own = authors().get(id.client) ?? [];
    let [low, high] = [0, own.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((own[middle]?.clock ?? 0) <= id.clock) low = middle + 1;
      else high = middle;
    }
    const copy = own[low - 1];
    return copy && id.clock < copy.clock + copy.length
      ? { client: copy.of.client, clock: copy.of.clock + id.clock - copy.clock }
      : id;
  };

  /** The lines that hold copies of the same letters, as they should follow one another. */
  const lines = (): readonly (readonly Y.Item[])[] => {
    const here = [...copies.values()].filter((all) => all.some((copy) => isAny(doc, copy)));
    return [...news].flatMap((key) => {
      const mine = copies.get(key) ?? [];
      // (By where the letters are that they share: the others of a note may be in a line that has nothing to do with it.)
      const withLines = here.flatMap((all) => {
        const line = lineOf(
          doc,
          all.flatMap((a) => mine.flatMap((b) => shared(a, b))),
        );
        return line ? [{ line, size: all.reduce((n, { length }) => n + length, 0) }] : [];
      });
      if (withLines.length < 2) return [];
      withLines.sort((a, b) => b.size - a.size || (isBefore(a.line, b.line) ? -1 : 1));
      return [withLines.map(({ line }) => line)];
    });
  };

  /** The letters there are now, in order, and the copies of each as they stand on the page. (Two notes may tell of one letter.) */
  const lettersNow = (
    same: readonly Copy[],
    start: number,
    length: number,
  ): readonly Letter[][] => {
    const now = new Map<number, Map<string, Letter>>();
    for (const copy of same)
      for (const { item, from, to } of onPage(doc, copy))
        for (let clock = from; clock < to; clock++) {
          const first = copy.of.clock + clock - copy.clock;
          if (first < start || first >= start + length) continue;
          const { client } = copy;
          const there = now.get(first) ?? new Map<string, Letter>();
          now.set(first, there.set(`${client}-${clock}`, { client, clock, item }));
        }
    return [...now]
      .sort(([a], [b]) => a - b)
      .map(([, letters]) =>
        [...letters.values()].sort((a, b) =>
          a.item === b.item ? a.clock - b.clock : isBefore(a.item, b.item) ? -1 : 1,
        ),
      );
  };

  /**
   * All but one of each letter: of those in the last text that has it, the first stays. A block that is there twice (one id) is somebody else's work (`joinCopies`), and
   * which of the two stays goes by another rule: its letters wait in `news` until there is one of it, or two people
   * might each take away the copy that the other one leaves.
   */
  const twins = (): readonly Id[] => {
    const out: Id[] = [];
    // (A page that opens brings all its notes at once: only the few that meet are compared with one another.)
    const groups = overlapping([...copies.values()].flat().filter((copy) => isAny(doc, copy)));
    if (groups.length === 0) return out;
    const fresh = [...news].flatMap((key) =>
      (copies.get(key) ?? []).map((copy) => [key, copy] as const),
    );
    for (const group of groups) {
      const keys = fresh.flatMap(([key, copy]) => (isSame(copy, group) ? [key] : []));
      if (keys.length === 0) continue;
      // Once for the whole group, and not for each note: two notes about parts of one word would each leave another
      // copy, and then none was left.
      const found = lettersNow(group.copies, group.of.clock, group.length);
      const isLast = isWrittenIn(found);
      for (const there of found) {
        if (there.length < 2) continue;
        if (isOneBlock(there.map(({ item }) => item))) {
          for (const key of keys) waiting.add(key);
          continue;
        }
        const last = there.at(-1);
        const stays = isLast ? last : there.find(({ item }) => item.parent === last?.item.parent);
        out.push(...there.filter((letter) => letter !== stays));
      }
    }
    return out;
  };

  /** Names of notes of mine that went. Yjs never lets go of a name, so they are used again. */
  const free = new Set<string>();
  const forget = (key: string): void => {
    meta.delete(key);
    read(key);
    if (key.startsWith(`${CUT}${me}-`)) free.add(key);
  };
  /** Write a note about letters of this author, the first of them with this clock. */
  const write = (client: number, clock: number, again: readonly Again[]): void => {
    let key = `${CUT}${client}-${clock}`;
    // (What two editors both write as somebody else has to be the same with both.)
    if (client === me && doc.clientID === me)
      for (const name of free) {
        free.delete(name);
        if (meta.has(name)) continue;
        key = name;
        break;
      }
    meta.set(key, noteOf(client, again));
    read(key);
  };
  const isOver = (times: number): boolean => {
    let count = 0;
    for (const all of copies.values()) count += all.length;
    return copies.size > times * NOTES || count > times * COPIES;
  };
  const pruneNotes = (): void => {
    if (!isOver(1)) return;
    for (const [key, all] of [...copies]) if (!all.some((c) => isAny(doc, c))) forget(key);
    if (isOver(2)) for (const key of [...copies.keys()]) if (isOver(1)) forget(key);
  };

  /** `again`: a copy goes to another place. What was written beside it is no part of it, and has a note of its own. */
  const note = (tr: Y.Transaction, again = false): void => {
    const { before, now } = letters(tr);
    if (now.length === 0 || before.length === 0 || now.length > MANY) return;
    const left = [...before];
    for (const run of now) {
      const at = left.findIndex(({ text }) => text.endsWith(run.text));
      const from = left[at];
      if (!from) continue;
      left.splice(at, 1);
      const taken = from.ids.slice(-run.ids.length);
      const old = taken.map(firstOf);
      const written = run.ids.flatMap((id, i) => (old[i] ? [{ id, of: old[i] }] : []));
      const isBeside = (_: Again, i: number): boolean => again && old[i] === taken[i];
      for (const part of [written.filter((one, i) => !isBeside(one, i)), written.filter(isBeside)])
        if (part[0]) write(doc.clientID, part[0].id.clock, part);
    }
    pruneNotes();
  };
  const say = (again: readonly Again[]): void => {
    const [first] = again;
    if (!first) return;
    // (Whoever joins two copies of a block writes as somebody else.)
    const { client, clock } = first.id;
    const others = again.filter(({ id }) => id.client !== client);
    if (others.length > 0) say(others);
    const mine = again.filter(({ id }) => id.client === client);
    write(
      client,
      clock,
      mine.map(({ id, of }) => ({ id, of: firstOf(of) })),
    );
    pruneNotes();
  };
  return {
    note: (tr) => note(tr),
    say,
    firstOf,
    forgotten() {
      if (forgot.length === 0) return [];
      const gone = forgot;
      forgot = [];
      // (Two notes that went may tell of one letter.)
      const told = new Set<string>();
      return gone.flatMap((copy) => {
        const { client, clock, of } = copy;
        const out: Again[] = [];
        for (const { from, to } of onPage(doc, copy))
          for (let at = from; at < to; at++) {
            const name = `${client}-${at}`;
            if (told.has(name)) continue;
            told.add(name);
            out.push({
              id: { client, clock: at },
              of: { client: of.client, clock: of.clock + at - clock },
            });
          }
        return out;
      });
    },
    whereNow(id) {
      const first = firstOf(id);
      let last: Letter | null = null;
      const own = { ...first, length: 1, of: first };
      for (const copy of [own, ...[...copies.values()].flat()]) {
        if (!isSame(copy, own)) continue;
        const now = { client: copy.client, clock: copy.clock + first.clock - copy.of.clock };
        const item = letterAt(doc, now);
        // (The one that stays: `twins`.)
        if (!item) continue;
        const isOneText = last?.item.parent === item.parent;
        const isLater =
          last !== null &&
          (last.item === item ? last.clock < now.clock : isBefore(last.item, item));
        if (!last || isLater !== isOneText) last = { ...now, item };
      }
      return last && { client: last.client, clock: last.clock };
    },
    copiesOf(id) {
      const first = firstOf(id);
      const own = { ...first, length: 1, of: first };
      const again = [...copies.values()].flat().filter((copy) => isSame(copy, own));
      return [
        first,
        ...again.map(({ client, clock, of }) => ({
          client,
          clock: clock + first.clock - of.clock,
        })),
      ];
    },
    movers() {
      const all = [...copies.values()].flatMap((note) => note[0]?.client ?? []);
      return new Set([...new Set(all.reverse())].slice(0, MOVERS));
    },
    heard: () => told,
    hear(tr) {
      told = [];
      for (const key of tr.changed.get(meta as never) ?? []) {
        // as-ok: the map is only a key here
        if (!key?.startsWith(CUT)) continue;
        read(key);
        told.push(...(copies.get(key) ?? []));
        if (!tr.local) news.add(key);
      }
      return (client, clock) => {
        const first = firstOf({ client, clock });
        return [...copies.values()].some((all) =>
          all.some(
            (copy) =>
              isSame(copy, { of: first, length: 1 }) &&
              letterAt(doc, {
                client: copy.client,
                clock: copy.clock + (first.clock - copy.of.clock),
              }) !== null,
          ),
        );
      };
    },
    brings() {
      if (news.size > 0 && twins().length > 0) return true;
      looked();
      return false;
    },
    join(tr) {
      let moved = false;
      if (twins().length > 0)
        for (const group of lines()) moved = inOrder(group, deleting) || moved;
      if (moved) note(tr, true);
      waiting.clear();
      const gone = twins();
      looked();
      if (twice.size > TWICE) twice.clear();
      for (const id of gone) {
        const line = letterAt(doc, id)?.parent;
        const element = line instanceof Y.XmlText ? line.parent : null;
        if (element instanceof Y.XmlElement) twice.set(nameOfLetter(firstOf(id)), nameOf(element));
      }
      if (gone.length > 0) erase(doc, gone);
    },
    twice,
  };
}

/** Did somebody write something between the letters of the last copy, and nothing between those of the first? */
function isWrittenIn(letters: readonly (readonly Letter[])[]): boolean {
  const isApart = (which: 0 | -1): boolean =>
    letters.some((there, i) => {
      const [one, next] = [there.at(which), letters[i + 1]?.at(which)];
      return one !== undefined && next !== undefined && !isNext(one, next);
    });
  return isApart(-1) && !isApart(0);
}

/** Does `b` stand right behind `a`, in one text? */
function isNext(a: Letter, b: Letter): boolean {
  if (a.item.parent !== b.item.parent) return true;
  if (a.item === b.item) return b.clock === a.clock + 1;
  if (a.clock !== a.item.id.clock + a.item.length - 1 || b.clock !== b.item.id.clock) return false;
  let at = a.item.right;
  while (at && at !== b.item && (at.deleted || !at.countable)) at = at.right;
  return at === b.item;
}

/** Are two of these letters in lines that go by one id? */
function isOneBlock(items: readonly Y.Item[]): boolean {
  const lines = new Set(
    items.flatMap(({ parent }) => {
      const line = parent instanceof Y.XmlText ? parent.parent : null;
      return line instanceof Y.XmlElement ? [line] : [];
    }),
  );
  const names = [...lines].map(nameOf);
  return new Set(names).size < names.length;
}

/** Put lines that stand side by side (or the items they begin) in this order. Was there anything to do? */
function inOrder(
  lines: readonly Y.Item[],
  deleting: (elements: readonly Y.XmlElement[]) => void,
): boolean {
  let row = lines;
  while (new Set(row.map((item) => item.parent)).size > 1) {
    const up = row.flatMap((item) => {
      const { parent } = item;
      const isFirst =
        parent instanceof Y.XmlElement && childrenOf(parent).find((c) => !c.deleted) === item;
      return isFirst && parent._item ? [parent._item] : [];
    });
    if (up.length < row.length) return false;
    row = up;
  }
  const parent = row[0]?.parent;
  if (!(parent instanceof Y.XmlFragment) || new Set(row).size < row.length) return false;
  const all = parent.toArray();
  const places = row.map((item) => all.findIndex((child) => child._item === item));
  const [first, last] = [Math.min(...places), Math.max(...places)];
  if (first < 0 || last - first !== row.length - 1) return false;
  // What stands before a line it belongs behind is written again: the longest one stays the element it is.
  const top = places[0] ?? 0;
  const late = places.slice(1).filter((at, i) => at < Math.max(...places.slice(0, i + 1)));
  if (late.length === 0) return false;
  const elements = places.slice(1).flatMap((at) => {
    const element = all[at];
    return element instanceof Y.XmlElement ? [element] : [];
  });
  if (elements.length !== places.length - 1) return false;
  deleting(elements);
  parent.insert(
    top + 1,
    elements.map((element) => element.clone()),
  );
  for (const element of elements) parent.delete(parent.toArray().indexOf(element));
  return true;
}

/** Everything this is in, from the outside in. */
function pathTo(item: Y.Item): Y.Item[] {
  const out = [item];
  for (let at = item.parent; at instanceof Y.AbstractType && at._item; at = at._item.parent)
    out.unshift(at._item);
  return out;
}

function isBefore(a: Y.Item, b: Y.Item): boolean {
  const [x, y] = [pathTo(a), pathTo(b)];
  const i = x.findIndex((item, depth) => item !== y[depth]);
  const other = y[i];
  for (let at = x[i]?.right ?? null; at; at = at.right) if (at === other) return true;
  return false;
}

function erase(doc: Y.Doc, gone: readonly Id[]): void {
  const lines = new Map<Y.XmlText, Set<string>>();
  for (const id of gone) {
    const parent = letterAt(doc, id)?.parent;
    if (!(parent instanceof Y.XmlText)) continue;
    const all = lines.get(parent) ?? new Set();
    lines.set(parent, all.add(`${id.client}-${id.clock}`));
  }
  for (const [text, ids] of lines) {
    // Letters in a row go together: Yjs breaks a character of two units that is cut.
    const ranges: [number, number][] = [];
    let at = 0;
    for (const item of childrenOf(text)) {
      if (item.deleted || !item.countable) continue;
      for (let i = 0; i < item.length; i++, at++) {
        if (!ids.has(`${item.id.client}-${item.id.clock + i}`)) continue;
        const last = ranges.at(-1);
        if (last && last[0] + last[1] === at) last[1]++;
        else ranges.push([at, 1]);
      }
    }
    for (const [from, length] of ranges.reverse()) text.delete(from, length);
  }
}
