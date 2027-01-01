import type { ProseNode } from "../kernel/index.ts";

/**
 * The number of each letter of a line (and of each thing in it that is no letter), which it keeps wherever it goes.
 * Beside the page and never in it. A sync that has numbers of its own gives them (`name`); what is written here gets a
 * number below zero until then.
 */
export interface LetterIds {
  /** The numbers of a line, one for each place in its content. A line nobody asked for before gets new ones. */
  of(line: ProseNode): readonly number[];
  has(line: ProseNode): boolean;
  /** Where in a line this number (one of today) is, or -1. A line without numbers does not get any. */
  find(line: ProseNode, id: number): number;
  name(line: ProseNode, ids: readonly number[]): void;
  fresh(): number;
  /** This number is that one from now on. */
  rename(from: number, to: number): void;
  /** The number of today for one that was noted before. */
  now(id: number): number;
}

/** Numbers in a row, as they are kept: the first one, and how many. */
type Runs = readonly number[];

function pack(ids: readonly number[]): Runs {
  const out: number[] = [];
  let end = Number.NaN;
  for (const id of ids) {
    if (id === end) out[out.length - 1] = (out.at(-1) ?? 0) + 1;
    else out.push(id, 1);
    end = id + 1;
  }
  return out;
}

function unpack(runs: Runs): readonly number[] {
  const out: number[] = [];
  for (let i = 0; i < runs.length; i += 2)
    for (let j = 0; j < (runs[i + 1] ?? 0); j++) out.push((runs[i] ?? 0) + j);
  return out;
}

/** The numbers of one editor. New ones count up from `next`. */
export function createLetterIds(next?: number): LetterIds {
  const lines = new WeakMap<ProseNode, { readonly runs: Runs; readonly at: number }>();
  /** Counts the names that were given. */
  let names = 0;
  let free = next ?? Number.MIN_SAFE_INTEGER;
  /** Renamed in a row, in the order of the old numbers: from, how many, to. */
  const renamed: { from: number; count: number; to: number }[] = [];
  /** The last entry that begins at or before this number. */
  const before = (id: number): number => {
    let [low, high] = [0, renamed.length];
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((renamed[middle]?.from ?? 0) <= id) low = middle + 1;
      else high = middle;
    }
    return low - 1;
  };
  const now = (id: number): number => {
    let is = id;
    // (A number that was given may be renamed again, when the note that it goes by is gone. Never in a circle, unless
    // the notes of somebody else make no sense.)
    for (let i = 0; i <= renamed.length && i < 1000; i++) {
      const run = renamed[before(is)];
      if (!run || is >= run.from + run.count) break;
      // (In this order: the sum of two numbers far below zero is not exact.)
      is = run.to + (is - run.from);
    }
    return is;
  };
  /** Does one of these numbers have another name today? */
  const isOld = (runs: Runs): boolean => {
    for (let i = 0; i < runs.length; i += 2) {
      const [first = 0, count = 0] = [runs[i], runs[i + 1]];
      const run = renamed[before(first + count - 1)];
      if (run && run.from + run.count > first) return true;
    }
    return false;
  };
  /** The numbers of today of a line, as they are kept. (An undo writes the very line of before.) */
  const runsOf = (line: ProseNode): Runs | null => {
    const known = lines.get(line);
    if (!known) return null;
    if (known.at === names) return known.runs;
    const runs = isOld(known.runs) ? pack(unpack(known.runs).map(now)) : known.runs;
    lines.set(line, { runs, at: names });
    return runs;
  };
  const fresh = (): number => free++;
  const name = (line: ProseNode, ids: readonly number[]): void =>
    void lines.set(line, { runs: pack(ids), at: names });
  return {
    of(line) {
      const known = runsOf(line);
      if (known) return unpack(known);
      const ids = Array.from({ length: line.content.size }, fresh);
      name(line, ids);
      return ids;
    },
    has: (line) => lines.has(line),
    find(line, id) {
      const runs = runsOf(line) ?? [];
      for (let i = 0, at = 0; i < runs.length; i += 2) {
        const [first = 0, count = 0] = [runs[i], runs[i + 1]];
        if (id >= first && id < first + count) return at + (id - first);
        at += count;
      }
      return -1;
    },
    name,
    fresh,
    rename(from, to) {
      if (from === to) return;
      names++;
      const at = before(from);
      const last = renamed[at];
      if (last && last.from + last.count === from && last.to + last.count === to) last.count++;
      else if (!last || last.from + last.count <= from)
        renamed.splice(at + 1, 0, { from, count: 1, to });
    },
    now,
  };
}
