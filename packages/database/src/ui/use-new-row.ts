import { useCallback, useEffect, useRef, useState } from "react";
import type { RowPosition } from "../adapter.ts";
import type { CellValue, Row } from "../model.ts";
import type { DatabaseHistory } from "../undo.ts";
import { saveInView } from "../view/saves.ts";
import { holdLetters } from "./held-letters.ts";

type Values = Readonly<Record<string, CellValue>>;

/** How long a new row may take to be on the screen before its page opens instead (ms). */
const LATE = 800;

/** Options of {@link useNewRow}. */
export interface NewRowOptions {
  readonly history: DatabaseHistory;
  /** The page the view stands in, for what is typed before the row is there. */
  readonly page: () => Document | undefined;
  /** What every row made in this view starts with. */
  readonly starters: Values;
  readonly rows: readonly Row[];
  readonly loading: boolean;
  /** More rows are left to load: the new one stands behind them. */
  readonly hasMore: boolean;
  readonly loadAll: () => void;
  /** The view draws no single rows (a chart): the row opens as a page. */
  readonly drawsRows: boolean;
  readonly onOpen: (row: Row) => void;
  readonly onAdded: () => void;
}

/** What {@link useNewRow} returns; all of it is on the shared UI state. */
export interface NewRow {
  readonly pendingRow: string | null;
  readonly setPendingRow: (id: string | null) => void;
  readonly startRow: (values?: Values, at?: RowPosition) => void;
  readonly placeNew: { current: (() => Values) | null };
}

/**
 * Making one row: the view shows it and starts on its name. Until it does, another press makes no second row, so a key
 * held on the button leaves no empty rows behind, and words typed too early wait for the name ({@link holdLetters}). A row that its view does not show (a chart, a
 * search it does not match) opens as a page.
 */
export function useNewRow(o: NewRowOptions): NewRow {
  const { rows, loading, hasMore, drawsRows } = o;
  const [pendingRow, setPendingRow] = useState<string | null>(null);
  const made = useRef<{ readonly id: string; readonly values: Values } | null>(null);
  const busy = useRef(false);
  const letters = useRef<(() => void) | null>(null);
  useEffect(() => () => letters.current?.(), []);
  const placeNew = useRef<(() => Values) | null>(null);
  const latest = useRef(o);
  latest.current = o;
  const startRow = useCallback((values?: Values, at?: RowPosition): void => {
    if (busy.current) return;
    busy.current = true;
    const { history, starters, onAdded, page } = latest.current;
    const doc = page();
    letters.current?.();
    letters.current = doc ? holdLetters(doc) : null;
    const start = { ...starters, ...values };
    saveInView(
      history.createRow(start, at).then(
        (id) => {
          made.current = { id, values: start };
          setPendingRow(id);
          onAdded();
        },
        (error: unknown) => {
          busy.current = false;
          letters.current?.();
          throw error;
        },
      ),
    );
  }, []);
  useEffect(() => {
    if (pendingRow === null) busy.current = false;
  }, [pendingRow]);
  const arrived = pendingRow !== null && rows.some((r) => r.id === pendingRow);
  useEffect(() => {
    if (pendingRow === null || loading) return;
    if (!arrived && hasMore) {
      latest.current.loadAll();
      return;
    }
    const open = (): void => {
      const now = Date.now();
      const { id, values } = made.current ?? { id: pendingRow, values: {} };
      const row = latest.current.rows.find((r) => r.id === pendingRow);
      setPendingRow(null);
      latest.current.onOpen(row ?? { id, values, order: 0, createdAt: now, updatedAt: now });
    };
    if (arrived && !drawsRows) {
      open();
      return;
    }
    const timer = setTimeout(open, LATE);
    return () => clearTimeout(timer);
  }, [pendingRow, arrived, loading, hasMore, drawsRows]);
  return { pendingRow, setPendingRow, startRow, placeNew };
}
