import * as Y from "yjs";
import type { Id } from "./again.ts";
import { childrenOf } from "./blocks.ts";
import { isLetters } from "./notes.ts";

/** Letters of one text in a row, each with its own number. */
export interface Run {
  readonly text: string;
  readonly ids: readonly Id[];
}

/** What this change took away and what it wrote, each text by itself. */
export function letters(tr: Y.Transaction): { readonly before: Run[]; readonly now: Run[] } {
  const { store, clientID } = tr.doc;
  const since = tr.beforeState.get(clientID) ?? 0;
  const isNew = (item: Y.Item): boolean => item.id.client === clientID && item.id.clock >= since;
  const [from, into] = [new Set<Y.XmlText>(), new Set<Y.XmlText>()];
  if (Y.getState(store, clientID) === since || tr.deleteSet.clients.size === 0)
    return { before: [], now: [] };
  // (A set of its own: the one of the library can only be asked when the change is over.)
  const gone = new Set<Y.Item>();
  Y.iterateDeletedStructs(tr, tr.deleteSet, (struct) => {
    if (!isLetters(struct) || isNew(struct) || !(struct.parent instanceof Y.XmlText)) return;
    gone.add(struct);
    from.add(struct.parent);
  });
  if (from.size === 0) return { before: [], now: [] };
  const structs = store.clients.get(clientID) ?? [];
  for (let i = Y.findIndexSS(structs, since); i < structs.length; i++) {
    const item = structs[i];
    if (item && isLetters(item) && !item.deleted && item.parent instanceof Y.XmlText)
      into.add(item.parent);
  }
  return {
    before: [...from].map((text) => runOf(text, (item) => gone.has(item))),
    now: [...into].map((text) => runOf(text, (item) => isNew(item) && !item.deleted)),
  };
}

function runOf(text: Y.XmlText, which: (item: Y.Item) => boolean): Run {
  let words = "";
  const ids: Id[] = [];
  for (const item of childrenOf(text)) {
    if (!(item.content instanceof Y.ContentString) || !which(item)) continue;
    words += item.content.str;
    for (let i = 0; i < item.length; i++)
      ids.push({ client: item.id.client, clock: item.id.clock + i });
  }
  return { text: words, ids };
}
