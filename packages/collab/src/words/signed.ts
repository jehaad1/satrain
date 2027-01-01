import * as Y from "yjs";
import type { Id } from "./again.ts";

/** Under this each editor writes how much it had seen of each author when it wrote letters again somewhere else. */
export const LOOK = "look:";
/** So many authors are named at once, and so many times are remembered. */
const [AUTHORS, TIMES] = [64, 8];
/** So long it may take until a change is where it belongs, ms. */
const ON_ITS_WAY_MS = 10_000;

/** From this clock of the writer on, they had seen so much of these authors. What is not named is as it was before. */
type Time = readonly [from: number, seen: Readonly<Record<string, number>>];

/** Anybody in the room can write a note, so nothing in it is believed. */
function timesOf(note: unknown): readonly Time[] {
  if (!Array.isArray(note)) return [];
  return note.slice(-TIMES).flatMap((time: unknown): readonly Time[] => {
    if (!Array.isArray(time)) return [];
    const [from, seen]: readonly unknown[] = time;
    if (typeof from !== "number" || typeof seen !== "object" || seen === null) return [];
    const all = Object.entries(seen).filter(([, clock]) => typeof clock === "number");
    return [[from, Object.fromEntries(all)]];
  });
}

/** How much of this author whoever wrote this letter had seen by then; `null` when they did not say. */
export function seenOf(meta: Y.Map<unknown>, { client, clock }: Id, author: number): number | null {
  const times = timesOf(meta.get(`${LOOK}${client}`)).filter(([from]) => from <= clock);
  return times.findLast(([, seen]) => seen[author] !== undefined)?.[1][author] ?? null;
}

/** What this editor has seen of the people it met. */
export function signed(
  doc: Y.Doc,
  meta: Y.Map<unknown>,
  here: () => ReadonlySet<number>,
  now: () => number,
): {
  /** Who is here now? */
  meet(): void;
  /** This change was heard, but is not on the page yet where it belongs: for a while it counts as not seen. */
  wait(change: Id): void;
  /** Writes it down. `from` is the own clock before the letters. */
  sign(from: number): void;
} {
  const own = doc.clientID;
  const met = new Set<number>();
  let waiting: readonly (Id & { readonly at: number })[] = [];
  const isWaiting = ({ at }: { readonly at: number }): boolean => at > now() - ON_ITS_WAY_MS;
  const seenNow = (client: number): number => {
    const first = waiting.filter((one) => one.client === client).map(({ clock }) => clock);
    return Math.min(Y.getState(doc.store, client), ...first);
  };
  const wait = ({ client, clock }: Id): void => {
    const before = waiting.find((one) => one.client === client && isWaiting(one));
    waiting = [
      ...waiting.filter((one) => one.client !== client),
      { client, clock: Math.min(clock, before?.clock ?? clock), at: now() },
    ];
  };
  const meet = (): void => {
    for (const client of here()) if (client !== own) met.add(client);
    for (const client of met) if (met.size > AUTHORS) met.delete(client);
  };
  const sign = (from: number): void => {
    meet();
    waiting = waiting.filter(isWaiting);
    const times = timesOf(meta.get(`${LOOK}${own}`));
    const last: Record<string, number> = Object.assign({}, ...times.map(([, seen]) => seen));
    const news = [...met].flatMap((client) => {
      const clock = seenNow(client);
      return last[client] === clock ? [] : [[String(client), clock] as const];
    });
    if (news.length === 0) return;
    const all = [...times, [from, Object.fromEntries(news)] as const];
    // (The two oldest become one.)
    const [first, second] = all;
    const isFull = all.length > TIMES && first && second;
    const notes = isFull ? [[second[0], { ...first[1], ...second[1] }], ...all.slice(2)] : all;
    doc.transact(() => void meta.set(`${LOOK}${own}`, notes));
  };
  return { meet, wait, sign };
}
