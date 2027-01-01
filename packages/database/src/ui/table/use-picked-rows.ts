import { useMemo, useRef, useState } from "react";
import type { Row } from "../../model.ts";

/** The rows picked with their boxes: one at a time, with Shift everything from the last one, or all of them. */
export function usePickedRows(dataRows: readonly Row[]): {
  readonly selected: ReadonlySet<string>;
  /** The picked rows in the order of the table; one that is filtered away meanwhile does not count. */
  readonly rows: readonly Row[];
  readonly pick: (row: Row, shift: boolean) => void;
  readonly all: () => void;
  readonly none: () => void;
  /** Where the next Shift press starts from. */
  readonly from: (index: number) => void;
} {
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const start = useRef<number | null>(null);
  const rows = useMemo(
    () => (picked.size === 0 ? [] : dataRows.filter((r) => picked.has(r.id))),
    [picked, dataRows],
  );
  const selected = useMemo<ReadonlySet<string>>(() => new Set(rows.map((r) => r.id)), [rows]);
  return {
    selected,
    rows,
    pick: (row, shift) => {
      const at = dataRows.findIndex((r) => r.id === row.id);
      const from = start.current;
      setPicked((now) => {
        const next = new Set(now);
        if (shift && from !== null)
          for (const r of dataRows.slice(Math.min(from, at), Math.max(from, at) + 1))
            next.add(r.id);
        else if (next.has(row.id)) next.delete(row.id);
        else next.add(row.id);
        return next;
      });
      start.current = at;
    },
    all: () => setPicked(new Set(dataRows.map((r) => r.id))),
    none: () => setPicked(new Set()),
    from: (index) => {
      start.current = index;
    },
  };
}
