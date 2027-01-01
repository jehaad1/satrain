import type { SatrainEditor } from "@satrain/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { autoscrollStep, scrollParent, scrollSideways } from "../geometry/autoscroll.ts";
import { cellAt, cellPosOf } from "../geometry/cell-range.ts";

/** Less than this (px) is a tap: a finger is less steady than a mouse. */
const TAP = 8;

/** How far (px) from the finger the point is that picks: a knob stands on the border, its cell lies beside it. */
interface Lean {
  readonly x: number;
  readonly y: number;
}
const NO_LEAN: Lean = { x: 0, y: 0 };

/**
 * Picking cells with a finger, which has no Shift and scrolls when it drags over the text: from the handle of the
 * caret's cell, or by one of the two knobs of a selection, whose other corner stays. The cell under the finger is read
 * from the page as it is now, so a wide table and the page can scroll meanwhile. `Esc` or a second finger ends it where
 * it is: a selection has nothing to take back.
 */
export function useCellRange(
  editor: SatrainEditor,
  table: () => HTMLTableElement | null,
): {
  readonly picking: boolean;
  /** `fixed`: the cell that stays. A press that does not move is left to the click. */
  readonly start: (fixed: HTMLElement, e: React.PointerEvent<HTMLElement>, inside?: Lean) => void;
} {
  const [picking, setPicking] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const start = useCallback(
    (fixed: HTMLElement, e: React.PointerEvent<HTMLElement>, inside: Lean = NO_LEAN) => {
      const el = table();
      const win = el?.ownerDocument.defaultView;
      if (!el || !win || e.button !== 0 || !e.isPrimary) return;
      stop.current?.();
      const id = e.pointerId;
      const from = { x: e.clientX, y: e.clientY };
      const at = { ...from };
      const scroller = scrollParent(el);
      let head: HTMLElement | null = null;
      let moved = false;
      let frame = 0;
      let then = 0;
      const pick = (): void => {
        const cell = cellAt(el, at.x + inside.x, at.y + inside.y);
        if (!cell || cell === head) return;
        head = cell;
        const [anchorCell, headCell] = [cellPosOf(editor, fixed), cellPosOf(editor, cell)];
        if (anchorCell !== null && headCell !== null)
          editor.commands.setCellSelection({ anchorCell, headCell });
      };
      const tick = (now: number): void => {
        const dt = then ? now - then : 16;
        then = now;
        autoscrollStep(scroller, win, at.y, dt, win.innerHeight, from.y);
        scrollSideways(el.parentElement, at.x);
        pick();
        frame = win.requestAnimationFrame(tick);
      };
      const move = (ev: PointerEvent): void => {
        if (ev.pointerId !== id) return;
        at.x = ev.clientX;
        at.y = ev.clientY;
        if (moved || Math.hypot(at.x - from.x, at.y - from.y) < TAP) return;
        moved = true;
        setPicking(true);
        frame = win.requestAnimationFrame(tick);
      };
      const finish = (): void => {
        win.cancelAnimationFrame(frame);
        for (const [name, fn] of events) win.removeEventListener(name, fn as EventListener, true);
        stop.current = null;
        if (!moved) return;
        setPicking(false);
        editor.focus();
      };
      const up = (ev: PointerEvent): void => {
        if (ev.pointerId !== id) return;
        if (moved) pick();
        finish();
      };
      const events: readonly (readonly [string, (ev: never) => void])[] = [
        ["pointermove", move],
        ["pointerup", up],
        ["pointercancel", up],
        ["pointerdown", finish],
        ["blur", finish],
        [
          "keydown",
          (ev: KeyboardEvent) => {
            if (ev.key !== "Escape") return;
            ev.stopPropagation();
            ev.preventDefault();
            finish();
          },
        ],
      ];
      for (const [name, fn] of events) win.addEventListener(name, fn as EventListener, true); // as-ok: each handles its own event
      stop.current = finish;
    },
    [editor, table],
  );
  return { picking, start };
}
