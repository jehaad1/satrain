import type { ProseNode } from "../kernel/index.ts";

/** Where blocks with the wanted ids start (`pos` = node start, `size` = node size). One pass, stops when all are found. */
export function locateBlocks(
  doc: ProseNode,
  ids: ReadonlySet<string>,
): ReadonlyMap<string, { readonly pos: number; readonly size: number }> {
  const found = new Map<string, { pos: number; size: number }>();
  if (ids.size === 0) return found;
  doc.descendants((node, pos) => {
    const id = node.attrs["id"];
    if (typeof id === "string" && ids.has(id) && !found.has(id))
      found.set(id, { pos, size: node.nodeSize });
    return found.size < ids.size;
  });
  return found;
}
