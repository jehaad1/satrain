import type { MediaContext, SatrainEditor } from "@satrain/core";
import { activeElementOf } from "./dom-root.ts";
import { rectOf } from "./rect.ts";

// module-state-ok: immutable interaction constants (percent steps, bounds mirror the schema: 5–100 %)
const STEP = 5;
const STEP_BIG = 20;
const MIN = 5;
const MAX = 100;

const clamp = (pct: number): number => Math.round(Math.min(MAX, Math.max(MIN, pct)) * 10) / 10;

/** Persist the width (one transaction = one undo step). Only image and video carry a width. */
function commit(
  editor: SatrainEditor,
  media: Pick<MediaContext, "pos" | "kind">,
  width: number,
): boolean {
  const args = { pos: media.pos, attrs: { width } };
  if (media.kind === "image") return editor.commands.updateImage(args);
  if (media.kind === "video") return editor.commands.updateVideo(args);
  return false;
}

/**
 * Pointer resize of a media block from a bar at one of its sides (EC-MED-20): the width is a percentage of the content
 * column, dragging outward widens (in RTL too), a centered block grows on both sides so its edge stays under the pointer,
 * the preview is a CSS custom property (no transactions while dragging) and `Esc` cancels.
 */
export function beginMediaResize(
  editor: SatrainEditor,
  media: MediaContext,
  figure: HTMLElement,
  start: PointerEvent,
  side: "start" | "end" = "end",
): void {
  const container = figure.parentElement;
  if (!container) return;
  start.preventDefault();
  const doc = figure.ownerDocument;
  const win = doc.defaultView ?? window;
  const startPx = rectOf(figure).width;
  const columnPx = rectOf(container).width || 1;
  const right = (side === "end") === (getComputedStyle(figure).direction !== "rtl");
  const sign = (right ? 1 : -1) * (media.align === "center" ? 2 : 1);
  const original = figure.style.getPropertyValue("--satrain-media-width");
  let width = clamp((startPx / columnPx) * 100);
  const startWidth = width;

  // A second finger on the screen is not the one that drags.
  const other = (e: PointerEvent): boolean => e.pointerId !== start.pointerId;
  const onMove = (e: PointerEvent): void => {
    if (other(e)) return;
    width = clamp(((startPx + sign * (e.clientX - start.clientX)) / columnPx) * 100);
    figure.style.setProperty("--satrain-media-width", `${width}%`);
  };
  const finish = (cancel: boolean): void => {
    gone();
    win.removeEventListener("pointermove", onMove, true);
    win.removeEventListener("pointerup", onUp, true);
    win.removeEventListener("pointercancel", onCancel, true);
    win.removeEventListener("keydown", onKey, true);
    if (cancel || width === startWidth) {
      if (original) figure.style.setProperty("--satrain-media-width", original);
      else figure.style.removeProperty("--satrain-media-width");
    } else commit(editor, media, width);
    editor.focus();
  };
  const onUp = (e: PointerEvent): void => {
    if (!other(e)) finish(false);
  };
  const onCancel = (e: PointerEvent): void => {
    if (!other(e)) finish(true);
  };
  const onKey = (k: KeyboardEvent): void => {
    if (k.key !== "Escape") return;
    k.preventDefault();
    k.stopPropagation();
    finish(true);
  };
  // The app may close the page while the button is down.
  const gone = editor.on("destroy", () => finish(true));
  win.addEventListener("pointermove", onMove, true);
  win.addEventListener("pointerup", onUp, true);
  win.addEventListener("pointercancel", onCancel, true);
  win.addEventListener("keydown", onKey, true);
}

/**
 * `Alt+←/→` on a selected image/video: 5 % per press (`Shift` 20 %). A size is a value: → is wider in both directions of
 * writing. Returns a disposer.
 */
export function attachMediaKeys(editor: SatrainEditor, doc: Document = document): () => void {
  const onKeyDown = (e: KeyboardEvent): void => {
    if (!e.altKey || e.ctrlKey || e.metaKey || !editor.isMounted || !editor.isEditable) return;
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (!editor.tiptap.view.dom.contains(activeElementOf(editor.tiptap.view.dom))) return;
    const media = editor.selection.media();
    if (!media?.nodeSelected || (media.kind !== "image" && media.kind !== "video")) return;
    const figure = editor.tiptap.view.nodeDOM(media.pos);
    if (!(figure instanceof HTMLElement)) return;
    const widen = e.key === "ArrowRight";
    const current =
      media.width ??
      clamp((rectOf(figure).width / (rectOf(figure.parentElement ?? figure).width || 1)) * 100);
    const step = e.shiftKey ? STEP_BIG : STEP;
    e.preventDefault();
    e.stopPropagation();
    commit(editor, media, clamp(current + (widen ? step : -step)));
  };
  doc.addEventListener("keydown", onKeyDown, true);
  return () => doc.removeEventListener("keydown", onKeyDown, true);
}
