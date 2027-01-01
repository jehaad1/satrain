import { useEffect, useMemo, useRef, useState } from "react";
import type { Row } from "../../model.ts";
import { type CellPos, clampCell } from "../../view/grid-nav.ts";

/** A cell that was picked: its row by id, and the number the row had then. */
interface Place extends CellPos {
  readonly id: string | null;
}

/** The cell that is being written, and the character that started it. */
export type EditedCell = CellPos & { readonly seed: string | undefined };

/** Options of {@link useCurrentCell}. */
export interface CurrentCellOptions {
  readonly rows: readonly Row[];
  readonly cols: number;
  readonly body: () => HTMLElement | null;
  /** The row of the current cell went from one place to another (a sort, a row that somebody added above it). */
  readonly onCarried: (from: number, to: CellPos) => void;
}

/** What {@link useCurrentCell} returns. */
export interface CurrentCell {
  readonly active: CellPos;
  readonly editing: EditedCell | null;
  /** Make a cell the current one; with `focus` it gets the keys as soon as it is drawn. */
  readonly pick: (at: CellPos, focus: boolean) => void;
  readonly edit: (at: CellPos, seed: string | undefined) => void;
  /** Stop writing. */
  readonly stop: () => void;
  /** Give the keys to the current cell. */
  readonly focus: () => void;
  /** A cell got the focus by itself (Tab, a screen reader, a page of a row that closed): it becomes the current one. */
  readonly arrived: (at: CellPos) => void;
}

/** Where a row is now: at its old number, or the nearest place that shows it (a row can stand in several groups). */
export function rowNow(rows: readonly Row[], at: Place): number {
  if (at.id === null || rows[at.row]?.id === at.id) return at.row;
  for (let d = 1; d <= Math.max(at.row, rows.length - at.row); d++) {
    if (rows[at.row - d]?.id === at.id) return at.row - d;
    if (rows[at.row + d]?.id === at.id) return at.row + d;
  }
  return -1;
}

/**
 * The current cell of the table, and the one that is being written. Both belong to a row and not to a number: a saved
 * value can sort its row away, and somebody else can add one above, while the next name is being typed.
 */
export function useCurrentCell(o: CurrentCellOptions): CurrentCell {
  const { rows, cols } = o;
  const [place, setPlace] = useState<Place>({ row: 0, col: 0, id: null });
  const [edited, setEdited] = useState<(Place & EditedCell) | null>(null);
  /** The place that waits for the focus (`true`: whichever is current). */
  const wanted = useRef<Place | boolean>(false);
  /** The cell chosen last, also before it is drawn as the current one. */
  const chosen = useRef(place);
  const latest = useRef(o);
  latest.current = o;

  const active = useMemo<CellPos>(() => {
    const row = rowNow(rows, place);
    return clampCell(
      { row: row < 0 ? place.row : row, col: place.col },
      { rows: rows.length, cols },
    );
  }, [rows, cols, place]);
  const editing = useMemo<EditedCell | null>(() => {
    const row = edited ? rowNow(rows, edited) : -1;
    return edited && row >= 0 ? { row, col: edited.col, seed: edited.seed } : null;
  }, [rows, edited]);

  const idAt = (row: number): string | null => latest.current.rows[row]?.id ?? null;
  const pick = (at: CellPos, focus: boolean): void => {
    const next = { row: at.row, col: at.col, id: idAt(at.row) };
    wanted.current = focus ? next : false;
    chosen.current = next;
    setPlace(next);
  };
  const arrived = (at: CellPos): void => {
    // A sheet that closes hands the focus to the cell it had before it opened: the one that waits for the keys stays.
    if (wanted.current || edited) return;
    const now = chosen.current;
    if (at.col !== now.col || at.row !== rowNow(latest.current.rows, now)) pick(at, false);
  };

  // The row that was being written is gone: the keys go back to the table.
  const lost = edited !== null && editing === null;
  useEffect(() => {
    if (!lost) return;
    setEdited(null);
    wanted.current = true;
  }, [lost]);

  const was = useRef({ place, row: active.row });
  useEffect(() => {
    const before = was.current;
    was.current = { place, row: active.row };
    if (before.place === place && before.row !== active.row)
      latest.current.onCarried(before.row, active);
  }, [place, active]);

  // Focus the current cell after it moved (it may need a render first when it was outside the window).
  useEffect(() => {
    if (!wanted.current || editing) return;
    // Keys can come faster than this runs: an effect of the render before must not answer for the next cell.
    if (typeof wanted.current === "object" && wanted.current !== place) return;
    const body = latest.current.body();
    const el = body?.querySelector<HTMLElement>(`[data-cell="${active.row}:${active.col}"]`);
    if (!el) return;
    // Somebody who pressed elsewhere meanwhile, and writes there, keeps the keys.
    const at = el.ownerDocument.activeElement;
    const away = at?.matches("input, textarea, [contenteditable=true]") && !body?.contains(at);
    if (!away) el.focus({ preventScroll: true });
    wanted.current = false;
  });

  return {
    active,
    editing,
    pick,
    edit: (at, seed) => {
      pick(at, false);
      setEdited({ row: at.row, col: at.col, id: idAt(at.row), seed });
    },
    stop: () => setEdited(null),
    focus: () => {
      wanted.current = true;
    },
    arrived,
  };
}
