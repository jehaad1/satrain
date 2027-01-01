import type { SatrainEditor } from "@satrain/core";
import { type EditorIcons, iconElement } from "../ui/icon.tsx";
import { availableItems, labelOf } from "./catalog.ts";
import type { BlockSign } from "./drag-look.ts";

/** Blocks whose copy would be an empty box: a film, a sound, a page of another site, and lines across the page. */
const UNSEEN = /^(video|audio|embed|bookmark|divider|pageBreak|toc)$/;

/** The sign and the name of a block that is dragged, when a small copy of it would show nothing (EC-DND-26). */
export function signOfBlock(
  editor: SatrainEditor,
  pos: number,
  icons?: EditorIcons,
): BlockSign | null {
  const node = editor.tiptap.state.doc.nodeAt(pos);
  if (!node || !UNSEEN.test(node.type.name)) return null;
  const item = availableItems(editor).find((one) => one.id === node.type.name);
  if (!item) return null;
  const { title } = node.attrs;
  const own = node.textContent.trim() || (typeof title === "string" ? title.trim() : "");
  const doc = editor.tiptap.view.dom.ownerDocument;
  return { icon: iconElement(doc, item.icon, icons), name: own || labelOf(editor, item) };
}
