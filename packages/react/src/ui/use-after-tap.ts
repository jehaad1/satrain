import type { SatrainEditor } from "@satrain/core";
import { useEffect, useRef, useState } from "react";

/** A tap has done all it does this long (ms) after the finger was lifted at the latest. */
const LANDS_MS = 400;

/**
 * `wanted`, but what was not on screen yet waits for the tap that is going on. Safari gives no click to a tap under
 * which something new appears (it takes it for a pointer that only came by). When a tablet's keyboard is hidden with its
 * own key, the text has the focus again with the first touch: a bar that came at once cost the person that tap, and the
 * caret and the keyboard with it.
 */
export function useAfterTap(
  wanted: boolean,
  editor: SatrainEditor,
  root: HTMLElement | null,
): boolean {
  const tapping = useRef(false);
  const waits = useRef(false);
  const shown = useRef(false);
  const [, look] = useState(0);
  useEffect(() => {
    if (!root) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const landed = (): void => {
      clearTimeout(timer);
      tapping.current = false;
      if (waits.current) look((n) => n + 1);
    };
    const down = (e: PointerEvent): void => {
      clearTimeout(timer);
      tapping.current = e.pointerType === "touch";
    };
    const up = (): void => {
      if (tapping.current) timer = setTimeout(landed, LANDS_MS);
    };
    root.addEventListener("pointerdown", down, true);
    root.addEventListener("pointerup", up, true);
    root.addEventListener("pointercancel", landed, true);
    root.addEventListener("mousedown", landed, true);
    const stop = editor.on("selectionChange", landed);
    return () => {
      clearTimeout(timer);
      tapping.current = false;
      root.removeEventListener("pointerdown", down, true);
      root.removeEventListener("pointerup", up, true);
      root.removeEventListener("pointercancel", landed, true);
      root.removeEventListener("mousedown", landed, true);
      stop();
    };
  }, [editor, root]);
  const now = wanted && (shown.current || !tapping.current);
  shown.current = now;
  waits.current = wanted && !now;
  return now;
}
