/** What the people who deleted something say about it: what they had seen of it, and which blocks went. */
import * as Y from "yjs";
import type { Id } from "./again.ts";
import { childrenOf } from "./blocks.ts";

/**
 * What I had seen of each author in the blocks I deleted: author, and the first of their changes I did not have. Under
 * `undone` the blocks that an undo of mine took away, two numbers each (`true`: too many to name).
 */
export type Seen = Readonly<Record<string, number>>;
export const undoneIn = (note: unknown): readonly number[] | true => {
  const undone: unknown = (note as { undone?: unknown } | undefined)?.undone; // as-ok: checked here
  return undone === true || (Array.isArray(undone) && undone.every(Number.isSafeInteger))
    ? (undone as readonly number[] | true) // as-ok: checked just now
    : [];
};

/** One change of somebody who deleted: these elements (two numbers each), and what they had seen of each author in them. */
export interface Went {
  readonly of: readonly number[] | true;
  readonly seen: Seen;
  /** When, in seconds. */
  readonly at: number;
}
export function wentIn(note: unknown): readonly Went[] {
  const { of, seen, at } = (note ?? {}) as Partial<Record<keyof Went, unknown>>; // as-ok: checked here
  if (typeof seen !== "object" || seen === null || Array.isArray(seen)) return [];
  if (of !== true && !(Array.isArray(of) && of.every(Number.isSafeInteger))) return [];
  return [{ of, seen: seen as Seen, at: Number(at) || 0 }]; // as-ok: a value that is no number compares as nothing seen
}
export const clientIn = (key: string): number => Number(key.split(":")[1]);

export const isNamed = (ids: readonly number[], { client, clock }: Id): boolean =>
  ids.some((id, i) => i % 2 === 0 && id === client && ids[i + 1] === clock);
export const around = ({ parent }: Y.Item): Y.Item | null =>
  parent instanceof Y.AbstractType ? parent._item : null;

/** Is this, or an element around it, among these (two numbers each)? */
export function isInOneOf(item: Y.Item | null, ids: readonly number[]): boolean {
  for (let at = item; at; at = around(at)) if (isNamed(ids, at.id)) return true;
  return false;
}

/**
 * Everyone who wrote in this block, and how much of what they ever wrote is here. The `movers` as well: somebody may have
 * taken words out of it before it was deleted, and who deletes it has seen that and did not delete those words.
 */
export function noteAuthors(
  type: { readonly _start: Y.Item | null; readonly _item?: Y.Item | null },
  into: Record<string, number>,
  store: Y.Doc["store"],
  movers: Iterable<number>,
): void {
  const own = type._item?.id.client;
  if (own !== undefined) into[own] = Y.getState(store, own);
  for (const client of movers) into[client] ??= Y.getState(store, client);
  // (No calls inside calls, however deep it is.)
  const open = [type];
  for (let at = open.pop(); at; at = open.pop())
    for (const { id, content } of childrenOf(at)) {
      into[id.client] ??= Y.getState(store, id.client);
      if (content instanceof Y.ContentType) open.push(content.type);
    }
}
