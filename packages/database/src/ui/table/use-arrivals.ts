import { useEffect, useRef, useState } from "react";
import type { Row } from "../../model.ts";
import type { CellPos } from "../../view/grid-nav.ts";
import { useDatabaseUI } from "../context.tsx";

/** Options of {@link useArrivals}. */
export interface ArrivalOptions {
  readonly rows: readonly Row[];
  /** A new row is there: start on its first cell. */
  readonly onNew: (at: CellPos) => void;
  /** A moved row is in its new place: its cell of the current column gets the focus. */
  readonly onMoved: (row: number) => void;
}

/** Follows a row that was just made or moved to where the table shows it. Returns: this row is being moved, or no row is (the move failed). */
export function useArrivals({
  rows,
  onNew,
  onMoved,
}: ArrivalOptions): (rowId: string | null) => void {
  const { pendingRow, setPendingRow } = useDatabaseUI();
  const [moved, setMoved] = useState<{ readonly id: string; readonly from: number } | null>(null);
  const latest = useRef({ onNew, onMoved });
  latest.current = { onNew, onMoved };
  useEffect(() => {
    const at = pendingRow ? rows.findIndex((r) => r.id === pendingRow) : -1;
    if (at < 0) return;
    setPendingRow(null);
    latest.current.onNew({ row: at, col: 0 });
  }, [pendingRow, rows, setPendingRow]);
  useEffect(() => {
    const at = moved ? rows.findIndex((r) => r.id === moved.id) : -1;
    if (at < 0 || at === moved?.from) return; // the new order is still on its way
    setMoved(null);
    latest.current.onMoved(at);
  }, [moved, rows]);
  return (id) => setMoved(id === null ? null : { id, from: rows.findIndex((r) => r.id === id) });
}
