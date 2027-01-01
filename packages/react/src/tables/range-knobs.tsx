import type { CellRange } from "../geometry/cell-range.ts";
import type { TableGrid } from "../geometry/table-grid.ts";

const SIZE = 12;
/** How far inside its corner cell (px) a knob picks: it stands on the border, and a level drag must not take the next row. */
const INSIDE = 9;

/**
 * The two knobs of selected cells, for a finger: each takes its corner along while the other one stays. With a keyboard
 * the same is Shift and the arrows, so they are only for the pointer.
 */
export function RangeKnobs({
  grid,
  range,
  onDown,
}: {
  readonly grid: TableGrid;
  readonly range: CellRange;
  /** A knob is pressed; `fixed` is the cell in the other corner. */
  readonly onDown: (
    fixed: HTMLElement,
    e: React.PointerEvent<HTMLElement>,
    inside: { readonly x: number; readonly y: number },
  ) => void;
}): React.JSX.Element {
  const { clip, rtl } = grid;
  const knob = (last: boolean): React.JSX.Element | null => {
    const x = last !== rtl ? range.right : range.left;
    const y = last ? range.bottom : range.top;
    if (x < clip.left - 1 || x > clip.right + 1 || y < clip.top - 1 || y > clip.bottom + 1)
      return null;
    return (
      <button
        key={last ? "last" : "first"}
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        className="satrain-table-knob"
        data-corner={last ? "last" : "first"}
        style={{
          left: 0,
          top: 0,
          width: SIZE,
          height: SIZE,
          transform: `translate(${x - SIZE / 2}px, ${y - SIZE / 2}px)`,
        }}
        onMouseDown={(e) => e.preventDefault()}
        onPointerDown={(e) =>
          onDown(last ? range.first : range.last, e, {
            x: x + (last !== rtl ? -INSIDE : INSIDE) - e.clientX,
            y: y + (last ? -INSIDE : INSIDE) - e.clientY,
          })
        }
      />
    );
  };
  return (
    <>
      {knob(false)}
      {knob(true)}
    </>
  );
}
