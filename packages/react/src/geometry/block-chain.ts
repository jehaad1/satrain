import type { SatrainEditor } from "@satrain/core";
import { rectOf } from "./rect.ts";

interface BlockLike {
  readonly attrs: Record<string, unknown>;
  readonly nodeSize: number;
  readonly type: { readonly name: string; readonly spec: { readonly group?: string } };
}
/** A movable block: its position and node. */
export interface Entry {
  readonly pos: number;
  readonly node: BlockLike;
}
/** The engine view (structurally typed through the editor). */
export type View = SatrainEditor["tiptap"]["view"];

/** Same rule as the behaviors: list items and nodes of the `block` group are movable blocks. */
function isBlockLevel(node: BlockLike): boolean {
  const name = node.type.name;
  return (
    name === "listItem" ||
    name === "taskItem" ||
    (node.type.spec.group ?? "").split(" ").includes("block")
  );
}

/** Movable blocks around a point, innermost first. */
export function chainAt(view: View, x: number, y: number, depth = 0): Entry[] {
  const doc = view.state.doc;
  const prose = rectOf(view.dom);
  const hit = view.posAtCoords({
    left: Math.min(Math.max(x, prose.left + 4), prose.right - 4),
    top: y,
  });
  // Over a bullet, a number or a checkbox the point is in the list's own padding, which belongs to the list, not to
  // the item beside it: look again from inside the item on that line, so the item (not the whole list) is the target.
  if (hit && hit.inside >= 0 && depth < 8) {
    const list = doc.nodeAt(hit.inside);
    if (list && LISTS.has(list.type.name)) {
      let found: { left: number; right: number } | null = null;
      list.forEach((_child, offset) => {
        if (found) return;
        const el = view.nodeDOM(hit.inside + 1 + offset) as HTMLElement | null;
        if (!el) return;
        const r = rectOf(el);
        if (y >= r.top && y < r.bottom) found = { left: r.left, right: r.right };
      });
      if (found) {
        const item = found as { left: number; right: number };
        const rtl =
          view.dom.ownerDocument.defaultView?.getComputedStyle(view.dom).direction === "rtl";
        const inner = rtl ? item.right - 2 : item.left + 2;
        if (Math.abs(inner - x) > 1) return chainAt(view, inner, y, depth + 1);
      }
    }
  }
  const chain: Entry[] = [];
  if (!hit) return chain;
  if (hit.inside >= 0) {
    const node = doc.nodeAt(hit.inside);
    if (node && isBlockLevel(node)) chain.push({ pos: hit.inside, node });
  }
  const $pos = doc.resolve(hit.pos);
  for (let d = $pos.depth; d > 0; d--) {
    const node = $pos.node(d);
    const pos = $pos.before(d);
    if (isBlockLevel(node) && !chain.some((c) => c.pos === pos)) chain.push({ pos, node });
  }
  return chain;
}

// module-state-ok: immutable schema vocabulary
const LISTS: ReadonlySet<string> = new Set(["bulletList", "orderedList", "taskList"]);
