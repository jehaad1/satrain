import type { EventMap } from "../events/types.ts";
import { blockIdKey } from "../ids/block-id-plugin.ts";
import {
  blockSelectionOf,
  type EditorState,
  NodeSelection,
  type ProseNode,
} from "../kernel/index.ts";
import { COMMENT_MARK } from "./anchors.ts";
import type { ThreadRange } from "./types.ts";

/** What a comment can be about: words, or a whole block. */
export interface FoundTarget {
  readonly ranges: readonly ThreadRange[];
  readonly blockId?: string;
}

/** The ranges that have something to read in them. */
export const withWords = (doc: ProseNode, ranges: readonly ThreadRange[]): readonly ThreadRange[] =>
  ranges.filter(({ from, to }) => from < to && doc.textBetween(from, to).trim() !== "");

/** What the `commentRequest` event says about it. */
export const eventOf = ({ ranges, blockId }: FoundTarget): EventMap["commentRequest"] => ({
  from: ranges[0]?.from ?? 0,
  to: ranges[ranges.length - 1]?.to ?? 0,
  ...(ranges.length > 1 ? { ranges } : {}),
  ...(blockId === undefined ? {} : { blockId }),
});

/** The line of an item is what is meant by the item: its nested items have lines of their own. */
// module-state-ok: immutable
const ITEMS: ReadonlySet<string> = new Set(["listItem", "taskItem"]);

/**
 * A line of text is commented on its words, like selected ones. A picture, a table or a box around several blocks has
 * no words of its own: the comment is about the block.
 */
function targetOfNode(doc: ProseNode, pos: number): FoundTarget | null {
  const node = doc.nodeAt(pos);
  const id: unknown = node?.attrs["id"];
  if (!node) return null;
  const line = ITEMS.has(node.type.name) ? node.firstChild : node;
  const mark = node.type.schema.marks[COMMENT_MARK];
  // What is dragged as one thing (a picture, an embed) is not its caption.
  if (line?.isTextblock && !line.type.spec.draggable && mark && line.type.allowsMarkType(mark)) {
    const from = line === node ? pos + 1 : pos + 2;
    const ranges = withWords(doc, [{ from, to: from + line.content.size }]);
    // A line without words: there is nothing to say anything about.
    return ranges.length > 0 ? { ranges } : null;
  }
  return typeof id === "string"
    ? { ranges: [{ from: pos, to: pos + node.nodeSize }], blockId: id }
    : null;
}

/** What a comment on this block is about, or `null`. */
export function targetOfBlock(state: EditorState, blockId: string): FoundTarget | null {
  let found: FoundTarget | null = null;
  if ((blockIdKey.getState(state)?.get(blockId) ?? 0) === 0) return null;
  state.doc.descendants((node, pos) => {
    if (found || node.isInline) return false;
    if (node.attrs["id"] !== blockId) return true;
    found = targetOfNode(state.doc, pos);
    return false;
  });
  return found;
}

/** What a comment on the selection is about, or `null`: only spaces, or an empty line. */
export function targetOfSelection(state: EditorState): FoundTarget | null {
  const { doc, selection } = state;
  if (selection instanceof NodeSelection && selection.node.isBlock)
    return targetOfNode(doc, selection.from);
  const blocks = blockSelectionOf(state)?.blocks;
  if (blocks?.[0]) {
    if (blocks.length === 1) return targetOfNode(doc, blocks[0].pos);
    // Several blocks: the words in them, or the first one when none of them has any.
    const words = withWords(doc, [{ from: selection.from, to: selection.to }]);
    return words.length > 0 ? { ranges: words } : targetOfNode(doc, blocks[0].pos);
  }
  const parts = selection.ranges.map(({ $from, $to }) => ({ from: $from.pos, to: $to.pos }));
  const ranges = [...withWords(doc, parts)].sort((a, b) => a.from - b.from);
  if (ranges.length > 0) return { ranges };
  // (By what it can do: the class would bring the tables into an editor without them.)
  if (selection.empty || "forEachCell" in selection) {
    // Only a caret: the line it is in. Only empty cells: the table.
    const { $from } = selection;
    for (let depth = $from.depth; depth > 0; depth--) {
      const node = $from.node(depth);
      const wanted = selection.empty ? node.isTextblock : node.type.name === "table";
      if (wanted) return targetOfNode(doc, $from.before(depth));
    }
  }
  return null;
}
