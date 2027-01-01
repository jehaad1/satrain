import * as Y from "yjs";

/** Yjs works through what is deleted level by level. It gets no more of them at once. */
const LEVELS = 400;

/** Is there something in this item that is more than so many levels down? Without calls inside calls. */
function isDeep(item: Y.Item): boolean {
  const open = [{ item, deep: 0 }];
  for (let at = open.pop(); at; at = open.pop()) {
    if (!(at.item.content instanceof Y.ContentType)) continue;
    if (at.deep > LEVELS) return true;
    const { _start } = at.item.content.type as { readonly _start: Y.Item | null }; // as-ok: every shared type has it
    for (let child = _start; child; child = child.right)
      open.push({ item: child, deep: at.deep + 1 });
  }
  return false;
}

/**
 * What is that far down goes from the inside out, a change for each part, here and in every editor that hears of it.
 * To be written again by whoever calls this: the page has the words of it.
 */
export function takeApart(fragment: Y.XmlFragment, change: (work: () => void) => void): void {
  const parts: { readonly parent: Y.XmlElement; readonly deep: number }[] = [];
  const open = fragment.toArray().map((one) => ({ one, deep: 1 }));
  for (let at = open.pop(); at; at = open.pop()) {
    const { one, deep } = at;
    if (!(one instanceof Y.XmlElement)) continue;
    if (deep % LEVELS === 0) parts.push({ parent: one, deep });
    for (const child of one.toArray()) open.push({ one: child, deep: deep + 1 });
  }
  for (const { parent } of parts.sort((a, b) => b.deep - a.deep))
    if (parent.length > 0) change(() => parent.delete(0, parent.length));
}

/**
 * A document cleans up blocks that are very deep in each other from the inside: the outer ones stay as deleted.
 */
export function cleansDeep(doc: Y.Doc): () => void {
  const { gcFilter } = doc;
  const filter = (item: Y.Item): boolean => gcFilter(item) && !isDeep(item);
  doc.gcFilter = filter;
  return () => {
    if (doc.gcFilter === filter) doc.gcFilter = gcFilter;
  };
}
