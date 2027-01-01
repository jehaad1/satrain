import type { Row } from "../../model.ts";
import type { RowGroup } from "../../query.ts";

/** What the keys of a card do. */
export interface CardKeys {
  readonly columns: readonly RowGroup[];
  readonly rtl: boolean;
  readonly editable: boolean;
  readonly focus: (id: string) => void;
  /** Alt and a sideways arrow: to the next column in reading direction. */
  readonly shift: (row: Row, from: string | null, step: 1 | -1) => void;
  /** Alt and an up or down arrow: one place up or down. */
  readonly nudge: (row: Row, from: string | null, step: 1 | -1) => void;
  readonly open: (row: Row) => void;
  readonly rename: (row: Row) => void;
  readonly remove: (row: Row) => void;
  readonly menu: (row: Row, from: string | null, anchor: HTMLElement) => void;
}

/** The nearest card in a direction, skipping empty columns. */
function neighbor(k: CardKeys, id: string, from: string | null, key: string): Row | undefined {
  const col = k.columns.findIndex((c) => c.key === from);
  const rows = k.columns[col]?.rows ?? [];
  const here = rows.findIndex((r) => r.id === id);
  if (key === "ArrowDown") return rows[here + 1];
  if (key === "ArrowUp") return rows[here - 1];
  const step = (key === "ArrowRight") === k.rtl ? -1 : 1;
  for (let c = col + step; c >= 0 && c < k.columns.length; c += step) {
    const other = k.columns[c]?.rows ?? [];
    if (other.length > 0) return other[Math.min(here, other.length - 1)];
  }
  return undefined;
}

/** The keyboard of a card: arrows walk, Alt and arrows move it, Enter opens, F2 renames, Delete removes. */
export function onCardKey(
  e: React.KeyboardEvent<HTMLElement>,
  row: Row,
  from: string | null,
  k: CardKeys,
): void {
  if ((e.target as HTMLElement).closest("input, button")) return; // as-ok: DOM event target
  const arrow = e.key.startsWith("Arrow");
  if (e.ctrlKey || e.metaKey) return;
  if (arrow && e.altKey) {
    if (!k.editable) return;
    const sideways = e.key === "ArrowLeft" || e.key === "ArrowRight";
    if (sideways) k.shift(row, from, (e.key === "ArrowRight") === k.rtl ? -1 : 1);
    else k.nudge(row, from, e.key === "ArrowUp" ? -1 : 1);
  } else if (arrow) {
    const next = neighbor(k, row.id, from, e.key);
    if (next) k.focus(next.id);
  } else if (e.key === "Enter" || e.key === " ") k.open(row);
  else if (e.key === "F2" && k.editable) k.rename(row);
  else if (e.key === "Delete" || e.key === "Backspace") k.remove(row);
  else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey))
    k.menu(row, from, e.currentTarget);
  else return;
  e.preventDefault();
}
