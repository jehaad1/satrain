import type { EditorState } from "../kernel/index.ts";
import { isItem } from "../placement/land.ts";
import { cellDepth } from "./place.ts";
import type { PasteTarget } from "./types.ts";

/** Blocks whose content is inline-only: pasted blocks are flattened to text there (EC-PST-11). */
// module-state-ok: immutable lookup table
const INLINE_ONLY = new Set(["toggleSummary", "caption", "figcaption", "tableCaption"]);

/** Describe where the caret is, for the planner (code → plain text only; a toggle's title → inline only). */
export function describeTarget(state: EditorState, features: ReadonlySet<string>): PasteTarget {
  const { $from, empty } = state.selection;
  const parent = $from.parent;
  const inCodeMark = $from.marks().some((m) => m.type.spec.code === true);
  // The `inline` profile's document holds exactly one paragraph: any second block (or hard break) cannot exist there,
  // so a multi-block paste is flattened to one line instead of losing everything after the first block.
  const singleBlockDoc = state.doc.type.spec.content === "paragraph";
  return {
    plainOnly: parent.type.spec.code === true || inCodeMark,
    // The text of a picture, a video or a file is its caption.
    inlineOnly: INLINE_ONLY.has(parent.type.name) || "src" in parent.attrs || singleBlockDoc,
    inItem: $from.depth > 1 && isItem($from.node(-1)) && $from.index(-1) === 0,
    inTable: cellDepth($from) > 0,
    singleBlock: singleBlockDoc,
    hasSelection: !empty,
    features,
  };
}
