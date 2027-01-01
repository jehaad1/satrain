import * as Y from "yjs";

/** What Yjs calls a letter: who wrote it, and as which of theirs. */
export interface Id {
  readonly client: number;
  readonly clock: number;
}

/** A letter that was written again: `id` is the one there now, `of` the one it is. */
export interface Again {
  readonly id: Id;
  readonly of: Id;
}

/** Says which letters were written again. */
export type Say = (again: readonly Again[]) => void;

/**
 * `work` writes letters that were somewhere else, in this order. Yjs gives them ids of their own; `say` hears which is
 * which.
 */
export function writeAgain(
  doc: Y.Doc | null,
  letters: readonly Id[],
  say: Say,
  work: () => void,
): void {
  const since = doc ? Y.getState(doc.store, doc.clientID) : 0;
  work();
  if (!doc) return;
  const structs = doc.store.clients.get(doc.clientID) ?? [];
  const now: Id[] = [];
  if (Y.getState(doc.store, doc.clientID) > since)
    for (let i = Y.findIndexSS(structs, since); i < structs.length; i++) {
      const item = structs[i];
      if (!(item instanceof Y.Item) || !(item.content instanceof Y.ContentString)) continue;
      for (let at = 0; at < item.length; at++)
        if (item.id.clock + at >= since)
          now.push({ client: item.id.client, clock: item.id.clock + at });
    }
  if (now.length !== letters.length) return;
  say(now.flatMap((id, i) => (letters[i] ? [{ id, of: letters[i] }] : [])));
}
