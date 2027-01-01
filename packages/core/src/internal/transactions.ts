import type { Transaction } from "../kernel/index.ts";

/** Meta key of a transaction that only gives blocks their ids. */
export const ID_FIX = "satrain:ids";

/** One that gives ids leaves every place where it was, also when it writes them all in one step. */
export const movesPlaces = (tr: Transaction): boolean => !tr.getMeta(ID_FIX);

/** Written by the Yjs binding from another client. */
export const isYSync = (tr: { getMeta(key: string): unknown }): boolean =>
  (tr.getMeta("y-sync$") as { isChangeOrigin?: boolean } | undefined)?.isChangeOrigin === true;

/** A transaction that came from another client (our OT client or a Yjs sync): never append to it (AGENTS.md §9). */
export const isRemote = (tr: { getMeta(key: string): unknown }): boolean =>
  tr.getMeta("satrain:remote") === true || isYSync(tr);

/** On what the rules of the page are shown after a change from outside: the changes of several people, together. */
export const MERGED = "satrain:merged";

/** On an undo or redo that has no place any more: what is left of it is done by the numbers of the letters. */
export const BY_NUMBER = "satrain:byNumber";

/** Steps that leave the page as it was: a title made a title, the same letter typed over a letter. */
export const changesNothing = ({
  docChanged,
  doc,
  before,
}: Pick<Transaction, "docChanged" | "doc" | "before">): boolean =>
  docChanged && doc.content.size === before.content.size && doc.eq(before);

/** Which undo or redo of this person is this, if it is one? */
export function undoOf(tr: { getMeta(key: string): unknown } | undefined): "undo" | "redo" | null {
  const own = tr?.getMeta("history$") as { readonly redo?: boolean } | undefined; // as-ok: the library's meta
  return own ? (own.redo ? "redo" : "undo") : null;
}
