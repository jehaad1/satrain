import type { ProseNode } from "../kernel/index.ts";
import { lettersOf, type Range } from "./ranges.ts";

/** More letters than this times this are not compared one by one. */
const COMPARED = 4_000_000;

/**
 * `now` is a copy of the line from another moment: what of the lost letters is not in it, and where it belongs.
 */
export function missing(
  old: ProseNode,
  now: ProseNode,
  lost: readonly Range[],
  start: number,
  counts: (index: number) => boolean = () => true,
): readonly { readonly from: number; readonly to: number; readonly at: number }[] {
  const a = lettersOf(old, 0, old.content.size);
  const b = lettersOf(now, 0, now.content.size);
  const match = matches(a, b);
  const out: { from: number; to: number; at: number }[] = [];
  let at = 0;
  for (let i = 0; i < a.length; i++) {
    const found = match[i] ?? -1;
    if (found >= 0) {
      at = found + 1;
      continue;
    }
    if (!lost.some(({ from, to }) => i >= from - start && i < to - start) || !counts(i)) continue;
    const last = out.at(-1);
    if (last && last.to === i && last.at === at) last.to = i + 1;
    else out.push({ from: i, to: i + 1, at });
  }
  return out;
}

/** For each letter of `a` its place in `b`, or -1: the longest common row of letters. */
export function matches(a: string, b: string): readonly number[] {
  const out = new Array<number>(a.length).fill(-1);
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) {
    out[head] = head;
    head++;
  }
  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail] === b[b.length - 1 - tail]
  ) {
    out[a.length - 1 - tail] = b.length - 1 - tail;
    tail++;
  }
  const [n, m] = [a.length - head - tail, b.length - head - tail];
  if (n === 0 || m === 0 || n * m > COMPARED) return out;
  const width = m + 1;
  const table = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      table[i * width + j] =
        a[head + i] === b[head + j]
          ? (table[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + j + 1] ?? 0);
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[head + i] === b[head + j]) {
      out[head + i] = head + j;
      i++;
      j++;
    } else if ((table[(i + 1) * width + j] ?? 0) >= (table[i * width + j + 1] ?? 0)) i++;
    else j++;
  }
  return out;
}

/** Places in a row. */
export interface Run {
  readonly from: number;
  readonly to: number;
}

/** Places that follow each other, as one run each. */
export function inRuns(places: readonly number[]): readonly Run[] {
  const out: { from: number; to: number }[] = [];
  for (const i of places) {
    const last = out.at(-1);
    if (last?.to === i) last.to++;
    else out.push({ from: i, to: i + 1 });
  }
  return out;
}

/** Matches in a row in both. */
export function runs(
  match: readonly number[],
): readonly { at: number; to: number; length: number }[] {
  const out: { at: number; to: number; length: number }[] = [];
  match.forEach((to, at) => {
    if (to < 0) return;
    const last = out.at(-1);
    if (last && last.at + last.length === at && last.to + last.length === to) last.length++;
    else out.push({ at, to, length: 1 });
  });
  return out;
}

/** The longest row of letters that both have, among those that are free. */
export function longest(
  a: string,
  isFree: (i: number) => boolean,
  b: string,
  isOpen: (j: number) => boolean,
): { readonly length: number; readonly i: number; readonly j: number } {
  let best = { length: 0, i: 0, j: 0 };
  let last = new Uint32Array(b.length + 1);
  for (let i = 0; i < a.length; i++) {
    const row = new Uint32Array(b.length + 1);
    if (isFree(i))
      for (let j = 0; j < b.length; j++) {
        if (a[i] !== b[j] || !isOpen(j)) continue;
        const length = (last[j] ?? 0) + 1;
        row[j + 1] = length;
        if (length > best.length) best = { length, i: i - length + 1, j: j - length + 1 };
      }
    last = row;
  }
  return best;
}
