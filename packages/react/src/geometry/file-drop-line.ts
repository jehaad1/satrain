import { fileDropGap, type SatrainEditor } from "@satrain/core";
import { useEffect } from "react";
import { useEditorContext } from "../context/editor-context.tsx";
import { fixedShift } from "./fixed-shift.ts";
import { rectOf } from "./rect.ts";

/** How far from a block the line stands where nothing is on its other side. */
const CLEAR = 4;

/** Where the line for the gap at `pos` is drawn: between the blocks beside it, as wide as they are. */
function lineAt(
  editor: SatrainEditor,
  pos: number,
): { left: number; width: number; top: number } | null {
  const { view } = editor.tiptap;
  const $pos = view.state.doc.resolve(pos);
  const elementAt = (at: number): Element | null => {
    const el = view.nodeDOM(at);
    return el instanceof Element ? el : null;
  };
  const above = $pos.nodeBefore ? elementAt(pos - $pos.nodeBefore.nodeSize) : null;
  const below = $pos.nodeAfter ? elementAt(pos) : null;
  const beside = below ?? above;
  if (!beside) return null;
  const { left, width } = rectOf(beside);
  const end = above ? rectOf(above).bottom : null;
  const start = below ? rectOf(below).top : null;
  const top =
    end === null ? (start ?? 0) - CLEAR : start === null ? end + CLEAR : (end + start) / 2;
  return { left, width, top };
}

/** The line that shows where files from the desktop would land, while they are held over the text (EC-DND-25). */
export function useFileDropLine(): void {
  const { editor, rootRef, portalHost } = useEditorContext();
  useEffect(() => {
    const root = rootRef.current;
    const win = root?.ownerDocument.defaultView;
    if (!root || !win) return;
    let line: HTMLElement | null = null;
    let raf = 0;
    const hide = (): void => {
      win.cancelAnimationFrame(raf);
      line?.remove();
      line = null;
    };
    const draw = (x: number, y: number): void => {
      const gap = fileDropGap(editor, { x, y });
      const at = gap === null ? null : lineAt(editor, gap);
      if (!at) {
        hide();
        return;
      }
      const host = portalHost(root).element;
      if (!line) {
        line = root.ownerDocument.createElement("div");
        line.className = "satrain-drop-indicator";
        host.append(line);
      }
      const shift = fixedShift(host);
      line.style.transform = `translate(${at.left + shift.x}px, ${at.top + shift.y - 1}px)`;
      line.style.width = `${at.width}px`;
    };
    const over = (e: DragEvent): void => {
      if (editor.mode !== "edit" || !e.dataTransfer?.types.includes("Files")) return;
      // Something in the page that takes files itself (a cell of a database, an editor in this one) shows its own way.
      const surface = editor.tiptap.view.dom;
      const mine =
        e.target instanceof Element && e.target.closest("[contenteditable=true]") === surface;
      if (!mine) {
        hide();
        return;
      }
      e.dataTransfer.dropEffect = "copy";
      const { clientX, clientY } = e;
      win.cancelAnimationFrame(raf);
      raf = win.requestAnimationFrame(() => draw(clientX, clientY));
    };
    const leave = (e: DragEvent): void => {
      const box = rectOf(root);
      const inside =
        e.clientX > box.left &&
        e.clientX < box.right &&
        e.clientY > box.top &&
        e.clientY < box.bottom;
      // Safari does not say where the pointer goes: only a pointer outside the editor has left it.
      if (!inside) hide();
    };
    root.addEventListener("dragover", over);
    root.addEventListener("dragleave", leave);
    win.addEventListener("drop", hide, true);
    win.addEventListener("dragend", hide, true);
    return () => {
      hide();
      root.removeEventListener("dragover", over);
      root.removeEventListener("dragleave", leave);
      win.removeEventListener("drop", hide, true);
      win.removeEventListener("dragend", hide, true);
    };
  }, [editor, rootRef, portalHost]);
}
