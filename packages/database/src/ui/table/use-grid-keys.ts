import type { Field, Row } from "../../model.ts";
import { type CellPos, type GridDims, nextCell, tabCell } from "../../view/grid-nav.ts";
import { parseNumberInput } from "../../view/input.ts";
import { letterKey } from "../letter-key.ts";

/** What the keys of the table act on, and what they can do. */
export interface GridKeys {
  readonly editing: boolean;
  readonly active: CellPos;
  readonly head: CellPos;
  readonly many: boolean;
  readonly dims: GridDims;
  readonly row: Row | undefined;
  readonly field: Field | undefined;
  readonly picked: number;
  readonly writable: (col: number) => boolean;
  readonly go: (to: CellPos) => void;
  readonly extend: (to: CellPos | null) => void;
  readonly pickAll: () => void;
  readonly pickNone: () => void;
  readonly pick: (row: Row) => void;
  readonly edit: (seed?: string) => void;
  readonly toggle: (row: Row) => void;
  readonly rate: (row: Row, n: number) => void;
  readonly clear: () => void;
  readonly removePicked: () => void;
  readonly fillDown: () => void;
  readonly open: ((row: Row) => void) | undefined;
  readonly menu: (row: Row) => void;
}

/** Keys that only move the current cell or change the selection. */
function moves(e: React.KeyboardEvent, k: GridKeys, mod: boolean): boolean {
  if (mod && letterKey(e) === "a") {
    k.pickAll();
    return true;
  }
  if (e.key === "Tab") {
    const next = tabCell(k.active, k.dims, e.shiftKey);
    if (next) k.go(next);
    return next !== null;
  }
  const to = nextCell(e.shiftKey ? k.head : k.active, e.key, k.dims, mod);
  if (to) (e.shiftKey ? k.extend : k.go)(to);
  return to !== null;
}

/** `Esc` takes one thing away at a time: selected cells, then picked rows; then the block itself hears it. */
function letGo(k: GridKeys): boolean {
  if (k.many) k.extend(null);
  else if (k.picked > 0) k.pickNone();
  else return false;
  return true;
}

/** Keys that change, open or edit something. */
function acts(e: React.KeyboardEvent, k: GridKeys, mod: boolean): boolean {
  const { row, field } = k;
  if (!row || !field) return false;
  const can = k.writable(k.active.col);
  switch (e.key) {
    case "Enter":
    case "F2":
      k.edit();
      return true;
    case "Delete":
    case "Backspace":
      if (k.picked > 0) k.removePicked();
      else k.clear();
      return true;
    case "ContextMenu":
      k.menu(row);
      return true;
    case "F10":
      if (e.shiftKey) k.menu(row);
      return e.shiftKey;
    case " ":
      if (e.shiftKey) k.pick(row);
      else if (field.type === "checkbox" && can) k.toggle(row);
      else k.open?.(row);
      return true;
    default:
  }
  if (mod && letterKey(e) === "d") {
    k.fillDown();
    return true;
  }
  if (e.key.length !== 1 || mod || e.altKey || !can) return false;
  if (field.type === "rating") {
    const stars = parseNumberInput(e.key); // `٣` as well
    if (stars === null) return false;
    k.rate(row, stars);
    return true;
  }
  if (field.type === "checkbox") return false;
  k.edit(e.key);
  return true;
}

/** The keyboard of the table, like a spreadsheet's. */
export function onGridKey(e: React.KeyboardEvent, k: GridKeys): void {
  const other =
    "input, select, textarea, [role=separator], [role=columnheader] button, .satrain-db-sum, .satrain-db-addrow";
  if (k.editing || e.nativeEvent.isComposing || (e.target as HTMLElement).closest(other)) return; // as-ok: DOM event target
  const mod = e.ctrlKey || e.metaKey;
  const done = moves(e, k, mod) || (e.key === "Escape" ? letGo(k) : acts(e, k, mod));
  if (done) e.preventDefault();
}
