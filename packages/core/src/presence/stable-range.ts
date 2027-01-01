import {
  type EditorState,
  type ProseNode,
  type ResolvedPos,
  type Selection,
  TextSelection,
} from "../kernel/index.ts";
import type { StableRange } from "../sync/types.ts";
import { locateBlocks } from "./locate.ts";

/** One end of a {@link StableRange}. */
export type StablePoint = StableRange["start"];

/** The deepest ancestor of `$pos` that carries a block id: `[id, start of its content]`. */
function anchorOf($pos: ResolvedPos): { id: string; start: number } | null {
  for (let depth = $pos.depth; depth > 0; depth--) {
    const id = $pos.node(depth).attrs["id"];
    if (typeof id === "string") return { id, start: $pos.start(depth) };
  }
  return null;
}

/** A position as `blockId + offset`: survives concurrent edits elsewhere in the document. */
export function toStablePoint(doc: ProseNode, pos: number): StablePoint | null {
  const found = anchorOf(doc.resolve(Math.max(0, Math.min(doc.content.size, pos))));
  return found ? { blockId: found.id, offset: pos - found.start } : null;
}

interface Corners {
  readonly $anchorCell?: ResolvedPos;
  readonly $headCell?: ResolvedPos;
}
/** The cells at the two corners of a cell selection: positions of the cells themselves. */
function cornersOf(selection: Selection): readonly [ResolvedPos, ResolvedPos] | null {
  const { $anchorCell, $headCell } = selection as Selection & Corners; // as-ok: optional members of a cell selection
  return $anchorCell && $headCell ? [$anchorCell, $headCell] : null;
}

/** The local selection as a {@link StableRange} (`null` when it is not inside an identified block). */
export function stableSelection(state: EditorState): StableRange | null {
  const { doc, selection } = state;
  const corners = cornersOf(selection);
  if (corners) {
    const [a, b] = corners.map(($cell) => toStablePoint(doc, $cell.pos));
    return a && b ? { start: a, end: b, cells: true } : null;
  }
  const { $from, $to } = selection;
  // Whole blocks of the page are between blocks, where there is no id around: say it by the blocks themselves.
  const start = toStablePoint(doc, $from.pos) ?? beside($from.nodeAfter, -1);
  const end = toStablePoint(doc, $to.pos) ?? beside($to.nodeBefore, -2);
  if (!start || !end) return null;
  return selection.head < selection.anchor ? { start, end, backward: true } : { start, end };
}

function beside(node: ProseNode | null, offset: -1 | -2): StablePoint | null {
  const id: unknown = node?.attrs["id"];
  return typeof id === "string" ? { blockId: id, offset } : null;
}

/** A stable point back to a document position (`null` when its block is gone); the offset is clamped into the block. */
export function resolveStablePoint(
  doc: ProseNode,
  point: StablePoint,
  located?: ReadonlyMap<string, { readonly pos: number; readonly size: number }>,
): number | null {
  // Published by somebody else's browser: it may be anything.
  if (!Number.isInteger(point?.offset)) return null;
  const block = (located ?? locateBlocks(doc, new Set([point.blockId]))).get(point.blockId);
  if (!block) return null;
  if (point.offset === -1) return block.pos;
  if (point.offset === -2) return block.pos + block.size;
  const start = block.pos + 1;
  return Math.max(start, Math.min(block.pos + block.size - 1, start + Math.max(0, point.offset)));
}

/** A text selection for the stable range (used by features that jump to a collaborator). */
export function selectionFor(doc: ProseNode, range: StableRange): Selection | null {
  const from = resolveStablePoint(doc, range.start);
  const to = resolveStablePoint(doc, range.end);
  return from === null || to === null
    ? null
    : TextSelection.between(doc.resolve(from), doc.resolve(to));
}
