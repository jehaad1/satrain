import { useLayoutEffect, useRef } from "react";
import type { GridBox, GridLine, TableGrid } from "../geometry/table-grid.ts";
import type { LineDrag } from "./use-line-drag.ts";

/** Cells copied at most: a line of a very long table shows the ones that fit on a screen anyway. */
const MOST = 60;

/** A copy of some rows or columns of a table: only its looks, nothing of it can be found, focused or read out. */
function copyLine(table: HTMLTableElement, drag: LineDrag): HTMLElement {
  const copy = table.cloneNode(false) as HTMLTableElement; // as-ok: a clone has the type of its original
  copy.style.cssText = "";
  const body = copy.appendChild(table.ownerDocument.createElement("tbody"));
  const rows = [...table.rows];
  const cellsOf = (row: HTMLTableRowElement): Element[] =>
    drag.axis === "row" ? [...row.cells] : [...row.cells].slice(drag.from, drag.from + drag.count);
  const picked =
    drag.axis === "row"
      ? rows.slice(drag.from, drag.from + Math.min(drag.count, MOST))
      : rows.slice(0, MOST);
  for (const row of picked) {
    const line = body.appendChild(table.ownerDocument.createElement("tr"));
    line.style.height = `${row.getBoundingClientRect().height}px`; // geometry-ok: a one-time copy at the start of a drag
    for (const cell of cellsOf(row)) {
      const twin = cell.cloneNode(true) as HTMLElement; // as-ok: a clone of a cell is one
      twin.style.width = `${cell.getBoundingClientRect().width}px`; // geometry-ok: as above
      twin.removeAttribute("data-edge");
      twin.classList.remove("selectedCell");
      line.append(twin);
    }
  }
  for (const el of copy.querySelectorAll("[id],[data-id],[contenteditable]")) {
    el.removeAttribute("id");
    el.removeAttribute("data-id");
    el.removeAttribute("contenteditable");
  }
  copy.removeAttribute("data-id");
  return copy;
}

/** Where the picked lines are, as one (they may run from right to left). */
export function band(lines: readonly GridLine[], drag: LineDrag): GridLine | null {
  const some = lines.slice(drag.from, drag.from + drag.count);
  if (some.length === 0) return null;
  const start = Math.min(...some.map((l) => l.start));
  return { start, size: Math.max(...some.map((l) => l.start + l.size)) - start };
}

/** The lines being dragged, following the pointer along its axis. */
export function LineGhost({
  grid,
  view,
  drag,
  table,
}: {
  readonly grid: TableGrid;
  readonly view: GridBox;
  readonly drag: LineDrag;
  readonly table: HTMLTableElement | null;
}): React.JSX.Element | null {
  const ref = useRef<HTMLDivElement | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the copy is made once, when the line is picked up
  useLayoutEffect(() => {
    if (table) ref.current?.replaceChildren(copyLine(table, drag));
  }, [table, drag.axis, drag.from, drag.count]);
  const line = band(drag.axis === "row" ? grid.rows : grid.cols, drag);
  if (!line) return null;
  const at = line.start + drag.offset;
  const row = drag.axis === "row";
  return (
    <div
      ref={ref}
      aria-hidden="true"
      inert
      className="satrain-table-copy satrain-prose"
      style={{
        left: 0,
        top: 0,
        width: row ? grid.right - grid.left : line.size,
        maxHeight: row ? undefined : view.bottom - view.top,
        transform: row ? `translate(${grid.left}px, ${at}px)` : `translate(${at}px, ${view.top}px)`,
      }}
    />
  );
}
