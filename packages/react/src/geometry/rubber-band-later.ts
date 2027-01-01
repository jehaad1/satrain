import type { SatrainEditor } from "@satrain/core";
import { whenIdle } from "../hooks/when-idle.ts";
import { rectOf } from "./rect.ts";

/**
 * `attachRubberBand` in a chunk of its own: nobody drags in the margin before the first idle moment. A press that is
 * faster than that is kept and played again when the code is here, with its release if that came too.
 */
export function attachRubberBandLater(
  editor: SatrainEditor,
  body: HTMLElement,
  host: () => HTMLElement,
): () => void {
  const win = body.ownerDocument.defaultView ?? window;
  let detach: (() => void) | null = null;
  let down: PointerEvent | null = null;
  let up: PointerEvent | null = null;

  const load = (): void => {
    import("./rubber-band.ts").then(
      ({ attachRubberBand }) => {
        if (detach) return; // asked twice, or gone meanwhile
        stopWaiting();
        detach = attachRubberBand(editor, body, host);
        if (down) body.dispatchEvent(new PointerEvent("pointerdown", down));
        if (up) win.dispatchEvent(new PointerEvent("pointerup", up));
      },
      () => {
        if (down) editor.focus(); // the next press asks again
        down = null;
      },
    );
  };
  const onDown = (e: PointerEvent): void => {
    if (e.button !== 0 || e.target !== body || e.pointerType === "touch") return;
    e.preventDefault();
    down = e;
    up = null;
    load();
  };
  const onUp = (e: PointerEvent): void => {
    if (down?.pointerId !== e.pointerId) return;
    up = e;
    // What is typed before the code is here must not get lost: under the text the place is known already.
    if (!editor.isMounted || !editor.isEditable) return;
    if (e.clientY > rectOf(editor.tiptap.view.dom).bottom) editor.focus("end");
  };
  const cancelIdle = whenIdle(win, load);
  const stopWaiting = (): void => {
    cancelIdle();
    body.removeEventListener("pointerdown", onDown);
    win.removeEventListener("pointerup", onUp, true);
  };
  body.addEventListener("pointerdown", onDown);
  win.addEventListener("pointerup", onUp, true);
  return () => {
    stopWaiting();
    detach?.();
    detach = stopWaiting;
  };
}
