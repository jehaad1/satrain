import * as Y from "yjs";
import type { Id } from "./again.ts";
import { childrenOf, typeOf } from "./blocks.ts";

/** A block as it was until this change, with its marks. The library's `clone` leaves out what is deleted. */
export function copyOf(
  tr: Y.Transaction,
  from: Y.XmlElement,
  letters: Id[] = [],
  kind: string = from.nodeName,
  was: (item: Y.Item) => boolean = (item) => !item.deleted || Y.isDeleted(tr.deleteSet, item.id),
): Y.XmlElement {
  const to = new Y.XmlElement(kind);
  for (const [name, item] of from._map)
    if (was(item) && (kind === from.nodeName || name === "id"))
      to.setAttribute(name, item.content.getContent().at(-1) as string); // as-ok: any JSON is stored
  const children = childrenOf(from).flatMap((item): (Y.XmlElement | Y.XmlText)[] => {
    const child = typeOf(item);
    if (!was(item)) return [];
    if (child instanceof Y.XmlElement) return [copyOf(tr, child, letters, child.nodeName, was)];
    if (!(child instanceof Y.XmlText)) return [];
    const text = new Y.XmlText();
    const marks: Record<string, unknown> = {};
    const delta: { insert: string; attributes: Record<string, unknown> }[] = [];
    for (const item of childrenOf(child)) {
      const { content, id, deleted } = item;
      if (deleted && !was(item)) continue;
      if (content instanceof Y.ContentFormat) {
        if (content.value === null) delete marks[content.key];
        else marks[content.key] = content.value;
      } else if (content instanceof Y.ContentString) {
        delta.push({ insert: content.str, attributes: { ...marks } });
        for (let i = 0; i < content.str.length; i++)
          letters.push({ client: id.client, clock: id.clock + i });
      }
    }
    text.applyDelta(delta);
    return [text];
  });
  to.insert(0, children);
  return to;
}
