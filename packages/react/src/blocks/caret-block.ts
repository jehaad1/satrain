import type { SatrainEditor } from "@satrain/core";

/** A block around the caret: where it starts, what it is and its id. */
export interface CaretBlock {
  readonly pos: number;
  readonly node: { readonly type: { readonly name: string } };
  readonly id: string;
}

/** The blocks around the selection head, innermost first (list items count as blocks; structural parts are skipped). */
export function caretChain(editor: SatrainEditor): CaretBlock[] {
  const out: CaretBlock[] = [];
  const { $head } = editor.tiptap.state.selection;
  for (let d = $head.depth; d > 0; d--) {
    const node = $head.node(d);
    const id = node.attrs["id"];
    if (typeof id !== "string") continue;
    if (/\bblock\b/.test(node.type.spec.group ?? "") || /Item$/.test(node.type.name))
      out.push({ pos: $head.before(d), node, id });
  }
  return out;
}

/** A selected block (the grip's block range, a picture) has its caret between blocks: the block starts at `from`. */
export function selectedBlock(editor: SatrainEditor): string | null {
  const { selection } = editor.tiptap.state;
  if (selection.empty) return null;
  const node = selection.$from.nodeAfter;
  const id = node?.attrs["id"];
  return node && !node.isInline && typeof id === "string" ? id : null;
}

/** Id of the innermost block the selection head is in. */
export function currentBlockId(editor: SatrainEditor): string | null {
  return selectedBlock(editor) ?? caretChain(editor)[0]?.id ?? null;
}
