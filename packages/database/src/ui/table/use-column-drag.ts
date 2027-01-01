import { rectOf } from "@satrain/react";
import { useCallback, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { FieldId } from "../../model.ts";
import { type CarriedColumn, carryColumn } from "../drag/carry-column.ts";
import { scrollSideways } from "../edge-scroll.ts";
import { followPress, swallowClick } from "../press-drag.ts";
import type { Column } from "./layout.ts";

/** The reorder in progress: which column is dragged and where it would land (indexes among the visible columns). */
export interface ColumnDrag {
  readonly from: number;
  readonly to: number;
}

/** Options of {@link useColumnDrag}. */
export interface ColumnDragOptions {
  readonly columns: readonly Column[];
  readonly dir: "ltr" | "rtl";
  readonly enabled: boolean;
  readonly onMove: (field: FieldId, to: number) => void;
}

/**
 * Dragging a column header by its label: a click (less than a few pixels) still sorts, a drag reorders. The landing
 * column comes from the pointer's offset along the header row from the inline start (mirrored in RTL), so frozen and
 * resized columns need no special case. A finger rests on the label before it drags. The click that ends a drag is swallowed (`wasDragged`).
 */
export function useColumnDrag({ columns, dir, enabled, onMove }: ColumnDragOptions): {
  readonly drag: ColumnDrag | null;
  readonly start: (index: number, e: React.PointerEvent<HTMLElement>) => void;
  readonly wasDragged: () => boolean;
} {
  const [drag, setDrag] = useState<ColumnDrag | null>(null);
  const swallow = useRef(false);
  const start = useCallback(
    (index: number, e: React.PointerEvent<HTMLElement>) => {
      const label = e.currentTarget;
      const win = label.ownerDocument.defaultView;
      const row = label.closest<HTMLElement>('[role="row"]');
      const column = columns[index];
      if (!enabled || !win || !row || !column || e.button !== 0) return;
      const scroller = label.closest<HTMLElement>(".satrain-db-scroll");
      let to = index;
      const landing = (clientX: number): number => {
        const box = rectOf(row);
        const x = dir === "rtl" ? box.right - clientX : clientX - box.left;
        if (x <= (columns[0]?.offset ?? 0)) return 0;
        const hit = columns.findIndex((c) => x >= c.offset && x < c.offset + c.width);
        return hit < 0 ? columns.length - 1 : hit;
      };
      const grid = label.closest<HTMLElement>(".satrain-db-grid");
      let held: CarriedColumn | null = null;
      const press = e.clientX;
      const rowAt = rectOf(row).left;
      /** How far the column may go: it stays inside its table. */
      const last = columns[columns.length - 1];
      const back = column.offset - (columns[0]?.offset ?? 0);
      const on = last ? last.offset + last.width - column.offset - column.width : 0;
      const reach = dir === "rtl" ? { min: -on, max: back } : { min: -back, max: on };
      followPress(win, e, {
        axis: "x",
        onStart: () => {
          held = grid ? carryColumn(grid, index, column.width) : null;
          setDrag({ from: index, to });
        },
        onFrame: (at, elapsed) => {
          if (scroller) scrollSideways(scroller, at.x, elapsed);
          to = landing(at.x);
          const scrolled = column.frozen ? 0 : rowAt - rectOf(row).left;
          held?.move(Math.max(reach.min, Math.min(reach.max, at.x - press + scrolled)), to);
          setDrag((d) => (d?.to === to ? d : { from: index, to }));
        },
        onEnd: ({ moved, apply }) => {
          if (!moved) return;
          swallowClick(win, swallow);
          const drop = (): void =>
            flushSync(() => {
              setDrag(null);
              if (apply && to !== index) onMove(column.field.id, to);
            });
          if (held) held.drop(drop);
          else drop();
        },
      });
    },
    [columns, dir, enabled, onMove],
  );
  return { drag: enabled ? drag : null, start, wasDragged: () => swallow.current };
}
