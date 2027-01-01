import type { SatrainEditor } from "@satrain/core";

type Marked = {
  readonly marks: readonly { readonly type: { readonly name: string }; readonly attrs: object }[];
};
const linkOf = (node: Marked | null | undefined): Marked["marks"][number] | undefined =>
  node?.marks.find((mark) => mark.type.name === "link");

/** On which side of the caret there is a link: a phone puts the caret at the end of the word that was tapped. */
export function linkAt(editor: SatrainEditor): -1 | 1 | null {
  if (!editor.isMounted) return null;
  const { $from } = editor.tiptap.state.selection;
  return linkOf($from.nodeBefore) ? -1 : linkOf($from.nodeAfter) ? 1 : null;
}

/** Where the link at the caret begins and ends, and its address. `null` with something selected, or beside a link. */
export function linkRange(
  editor: SatrainEditor,
): { readonly from: number; readonly to: number; readonly href: string } | null {
  const side = linkAt(editor);
  if (side === null) return null;
  const { $from, empty } = editor.tiptap.state.selection;
  if (!empty) return null;
  const { parent } = $from;
  let first = $from.textOffset === 0 && side < 0 ? $from.index() - 1 : $from.index();
  const mark = linkOf(parent.child(first));
  const href = mark && (mark.attrs as { readonly href?: unknown }).href; // as-ok: attributes of a mark
  if (typeof href !== "string") return null;
  // Bold words in it are nodes of their own, with an equal link.
  const same = (i: number): boolean => {
    const other = i >= 0 && i < parent.childCount ? linkOf(parent.child(i)) : undefined;
    return (other?.attrs as { readonly href?: unknown } | undefined)?.href === href; // as-ok: as above
  };
  let end = first + 1;
  while (same(first - 1)) first--;
  while (same(end)) end++;
  return { from: $from.posAtIndex(first), to: $from.posAtIndex(end), href };
}

/** Open the link at the caret: the same as a click with Mod, which a finger does not have. */
export function pressLink(editor: SatrainEditor): void {
  const side = linkAt(editor);
  if (side === null) return;
  const { view, state } = editor.tiptap;
  const { node, offset } = view.domAtPos(state.selection.from, side);
  const inner = node instanceof Element ? node.childNodes[side < 0 ? offset - 1 : offset] : node;
  const link = (inner instanceof Element ? inner : inner?.parentElement)?.closest("a[href]");
  const press = { bubbles: true, cancelable: true, metaKey: true };
  link?.dispatchEvent(new MouseEvent("click", press));
}
