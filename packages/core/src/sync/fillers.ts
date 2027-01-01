import type { ProseNode, TiptapEditor } from "../kernel/index.ts";
import { hashJSON } from "../stores/hash.ts";

/**
 * Cells that nobody made: a table where one person added a column and another a row has a hole, and the editor fills it.
 * Several editors may do that at the same moment. Their cells have to be the same ones, or the merge has them all, the
 * other rows are too short then, and everybody fills again: the table grew without an end.
 */
const FILLER = /^fill[0-9a-z]{8}$/;

/** Is this the id of a line that a repair made? */
export const isFillerId = (id: string): boolean => FILLER.test(id);

/** A second cell of that kind, when an undo or a copy brings one with an id that is taken. */
export const fillerLike = (id: string): string => `fill${hashed([id])}`;

const hashed = (from: readonly unknown[]): string => hashJSON(from).padStart(8, "0").slice(-8);

/** The id of the line in a filled-in cell: the same table, row and place give the same one in every editor. */
export function fillerId(table: ProseNode, row: ProseNode, at: number): string {
  return `fill${hashed([table.attrs["id"], firstId(row), at])}`;
}

/** The first id in a node that has none itself (a row, a cell). */
export function firstId(node: ProseNode): string | null {
  for (let at: ProseNode | null = node; at; at = at.firstChild) {
    const id: unknown = at.attrs["id"];
    if (typeof id === "string") return id;
  }
  return null;
}

/** Nothing is in it but an empty line. */
const isEmpty = (cell: ProseNode): boolean =>
  cell.childCount === 1 &&
  cell.firstChild?.isTextblock === true &&
  cell.firstChild.childCount === 0;

/** A cell of this kind that is still empty: it can go when nobody needs it. */
export const isFiller = (cell: ProseNode): boolean =>
  isEmpty(cell) &&
  isFillerId(firstId(cell) ?? "") &&
  cell.attrs["colspan"] === 1 &&
  cell.attrs["rowspan"] === 1;

/** Several editors filled the same hole: one cell stays, the one somebody has written in before the others. */
export function joinFillers(editor: TiptapEditor): void {
  const { tr } = editor.state;
  const cuts: { readonly pos: number; readonly size: number }[] = [];
  editor.state.doc.descendants((row, pos) => {
    if (row.type.spec["tableRole"] !== "row") return !row.isTextblock;
    const byId = new Map<string, { readonly cell: ProseNode; readonly pos: number }[]>();
    row.forEach((cell, offset) => {
      const id = firstId(cell);
      if (id && isFillerId(id))
        byId.set(id, [...(byId.get(id) ?? []), { cell, pos: pos + 1 + offset }]);
    });
    for (const same of byId.values()) {
      const stays = same.find(({ cell }) => !isEmpty(cell)) ?? same[0];
      for (const one of same)
        if (one !== stays && isEmpty(one.cell))
          cuts.push({ pos: one.pos, size: one.cell.nodeSize });
    }
    return true;
  });
  if (cuts.length === 0) return;
  for (const { pos, size } of cuts.sort((a, b) => b.pos - a.pos)) tr.delete(pos, pos + size);
  editor.view.dispatch(tr.setMeta("addToHistory", false));
}
