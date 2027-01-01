import type { ProseNode, Transaction } from "../kernel/index.ts";
import type { PolicyGuard } from "./policy.ts";

/** The addresses that are framed in a page, with their places. */
function framed(doc: ProseNode): { readonly pos: number; readonly url: string }[] {
  const out: { pos: number; url: string }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "embed") out.push({ pos, url: String(node.attrs["url"]) });
  });
  return out;
}

/**
 * Ask the host about each embedded page that a paste or an agent brings. What is refused comes in as a bookmark, or as
 * its address where there are none: nothing of it is loaded.
 */
export function askForEmbeds(tr: Transaction, policy: PolicyGuard): Transaction {
  const { schema } = tr.doc.type;
  const { embed, bookmark, paragraph } = schema.nodes;
  if (!embed || !paragraph) return tr;
  // One that stands on the page already was asked about before.
  const allowed = new Map(framed(tr.before).map(({ url }) => [url, true]));
  const found = framed(tr.doc);
  for (const { url } of found)
    if (!allowed.has(url))
      allowed.set(url, policy.check({ action: "embed", detail: url }) === true);
  for (const { pos, url } of found.reverse()) {
    const node = tr.doc.nodeAt(pos);
    if (!node || allowed.get(url)) continue;
    const attrs = { id: node.attrs["id"] };
    const card =
      bookmark?.create({ ...attrs, url }) ?? paragraph.create(attrs, url ? schema.text(url) : null);
    const caption = node.childCount > 0 ? [paragraph.create(null, node.content)] : [];
    tr.replaceWith(pos, pos + node.nodeSize, [card, ...caption]);
  }
  return tr;
}
