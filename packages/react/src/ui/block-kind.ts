import type { SatrainEditor } from "@satrain/core";
import { useEditorContext } from "../context/editor-context.tsx";
import { useEditorState } from "../hooks/use-editor-state.ts";

/** What words can become, in the order of the list. */
// module-state-ok: immutable lookup, never mutated
export const TURN_INTO: readonly string[] = [
  "paragraph",
  "heading1",
  "heading2",
  "heading3",
  "bulletList",
  "orderedList",
  "taskList",
  "toggle",
  "blockquote",
  "callout",
  "codeBlock",
];

type Node = SatrainEditor["tiptap"]["state"]["doc"];

/** What this node makes of the lines in it, as an id of the list above; `""`: nothing of its own. */
function kindOf(node: Node): string {
  const { name } = node.type;
  if (name === "heading") return `heading${node.attrs["level"]}`;
  if (name === "toggleSummary") return "toggle";
  return name !== "toggle" && name !== "paragraph" && TURN_INTO.includes(name) ? name : "";
}

/** Adds the kinds of the lines of `parent` between two places, and stops as soon as there are two. */
function collect(
  parent: Node,
  start: number,
  range: { readonly from: number; readonly to: number },
  around: string,
  found: Set<string>,
  first = 0,
): void {
  let at = start;
  for (let i = first; i < parent.childCount && at < range.to && found.size < 2; i++) {
    const node = parent.child(i);
    const end = at + node.nodeSize;
    if (end > range.from) {
      const kind = kindOf(node) || around;
      if (node.isTextblock) found.add(kind || "paragraph");
      else collect(node, at + 1, range, kind, found);
    }
    at = end;
  }
}

/** The kind of the selected lines, or `null` when they are of different kinds. */
export function blockKind(editor: SatrainEditor): string | null {
  if (!editor.isMounted) return "paragraph";
  const { $from, from, to } = editor.tiptap.state.selection;
  const depth = $from.sharedDepth(to);
  let around = "";
  for (let d = depth; d > 0 && !around; d--) around = kindOf($from.node(d));
  const parent = $from.node(depth);
  if (parent.isTextblock) return around || "paragraph";
  const found = new Set<string>();
  const index = $from.index(depth);
  collect(parent, $from.posAtIndex(index, depth), { from, to }, around, found, index);
  return found.size > 1 ? null : ([...found][0] ?? (around || "paragraph"));
}

/** {@link blockKind}, kept up to date. */
export function useBlockKind(): string | null {
  return useEditorState(useEditorContext().editor, blockKind, Object.is);
}
