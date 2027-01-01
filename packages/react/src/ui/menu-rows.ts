import type { MenuEntry, MenuItemSpec } from "./menu.tsx";

/** A row or a color that the keys can stand on. */
export interface Focusable {
  readonly id: string;
  readonly label: string;
  readonly disabled: boolean;
  readonly checked: boolean;
  readonly deeper?: boolean;
}

/** Everything in a menu that the keys can stand on, in reading order. */
export function focusables(entries: readonly MenuEntry[]): Focusable[] {
  const out: Focusable[] = [];
  for (const entry of entries) {
    if (!("kind" in entry))
      out.push({
        id: entry.id,
        label: entry.label,
        disabled: entry.disabled ?? false,
        checked: entry.checked ?? false,
        deeper: entry.children !== undefined,
      });
    else if (entry.kind === "swatches")
      for (const s of entry.swatches)
        out.push({ id: s.id, label: s.label, disabled: false, checked: s.checked ?? false });
  }
  return out;
}

/** The item at the end of a path of ids, or nothing on the first level (or when it is gone meanwhile). */
export function itemAt(
  entries: readonly MenuEntry[],
  path: readonly string[],
): MenuItemSpec | undefined {
  let at: MenuItemSpec | undefined;
  for (const id of path) {
    const next: readonly MenuEntry[] = at?.children ?? entries;
    const found = next.find(
      (i): i is MenuItemSpec => !("kind" in i) && i.id === id && i.children !== undefined,
    );
    if (!found) return at;
    at = found;
  }
  return at;
}

/** The places of each row of colors in the flat list. */
export function swatchRows(
  entries: readonly MenuEntry[],
  flat: readonly Focusable[],
): readonly (readonly number[])[] {
  const at = new Map(flat.map((f, i) => [f.id, i]));
  return entries.flatMap((e) =>
    "kind" in e && e.kind === "swatches" ? [e.swatches.flatMap((s) => at.get(s.id) ?? [])] : [],
  );
}

/** Colors to a line, as the style sheet lays them out (`.satrain-menu-swatch-row` in interaction.css). */
const PER_LINE = 7;

/** The lines that a row of colors is laid out in: up and down go from one to the next. */
export const swatchLines = (rows: readonly (readonly number[])[]): readonly (readonly number[])[] =>
  rows.flatMap((row) =>
    Array.from({ length: Math.ceil(row.length / PER_LINE) }, (_, i) =>
      row.slice(i * PER_LINE, (i + 1) * PER_LINE),
    ),
  );

/** A place in the window. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/**
 * Is a pointer that left a row at `from` on its way to the list beside it? True inside the triangle between that point
 * and the near side of the list, with a little slack for a hand that does not go straight.
 */
export function headsFor(
  from: Point,
  at: Point,
  list: Pick<DOMRect, "left" | "right" | "top" | "bottom">,
): boolean {
  const side = list.left >= from.x ? list.left : list.right <= from.x ? list.right : null;
  if (side === null) return false;
  const way = (at.x - from.x) / (side - from.x || 1);
  if (way <= 0 || way > 1) return false;
  const slack = 6;
  return (
    at.y >= from.y + (list.top - from.y) * way - slack &&
    at.y <= from.y + (list.bottom - from.y) * way + slack
  );
}
