import { rectOf } from "@satrain/react";
import { slideFrom, slideMs } from "./motion.ts";

/** The header and the rows of the table, without its groups and its sums: those have no cells that belong to a column. */
const rowsOf = (grid: Element): readonly Element[] => [
  ...grid.querySelectorAll(".satrain-db-row:not(.satrain-db-row--foot)"),
];
/** The cells of a row, without the one at its start (number, box, handle). */
const cellsOf = (row: Element): readonly HTMLElement[] =>
  [...row.querySelectorAll<HTMLElement>(":scope > :is(.satrain-db-th, .satrain-db-td)")].slice(1);
const headOf = (grid: Element): readonly Element[] => {
  const head = grid.querySelector(".satrain-db-row--head");
  return head ? cellsOf(head) : [];
};

/** Run `change`, which puts the columns in another order at once, and let every column slide to its new place. */
export function slideColumns(grid: Element, change: () => void): void {
  const before = new Map(headOf(grid).map((el) => [el, rectOf(el).left]));
  change();
  const ms = slideMs(grid);
  const off = headOf(grid).map((el) => (before.get(el) ?? rectOf(el).left) - rectOf(el).left);
  for (const row of rowsOf(grid))
    cellsOf(row).forEach((cell, i) => {
      const dx = off[i] ?? 0;
      if (Math.abs(dx) > 1) slideFrom(cell, { x: dx, y: 0, vx: 0, vy: 0 }, ms);
    });
}

/** A column that a drag has picked up. */
export interface CarriedColumn {
  /** The pointer has carried it `dx` px to the right, and it would land at `to`. */
  readonly move: (dx: number, to: number) => void;
  /** Let go: `change` puts it in its new place (or does nothing), and everything slides there. */
  readonly drop: (change: () => void) => void;
}

/**
 * Lift the whole column `from` out of its table: it follows the pointer, and the columns it passes make room. The cells
 * themselves move, by an attribute, so nothing is drawn twice and no row renders again.
 */
export function carryColumn(grid: HTMLElement, from: number, width: number): CarriedColumn {
  const toward = grid.matches(":dir(rtl)") ? 1 : -1;
  grid.style.setProperty("--satrain-db-room", `${width * toward}px`);
  grid.setAttribute("data-carrying", "");
  return {
    move: (dx, to) => {
      for (const row of rowsOf(grid))
        cellsOf(row).forEach((cell, i) => {
          // On the cells, not in a property of the grid: that would style every cell again in every frame.
          if (i === from) cell.style.translate = `${dx}px`;
          const how =
            i === from ? "held" : i > from && i <= to ? "back" : i < from && i >= to ? "on" : null;
          if (cell.getAttribute("data-carry") === how) return;
          if (how) cell.setAttribute("data-carry", how);
          else cell.removeAttribute("data-carry");
        });
    },
    drop: (change) =>
      slideColumns(grid, () => {
        const held = grid.querySelectorAll<HTMLElement>('[data-carry="held"]');
        grid.removeAttribute("data-carrying");
        for (const cell of grid.querySelectorAll("[data-carry]"))
          cell.removeAttribute("data-carry");
        for (const cell of held) cell.style.removeProperty("translate");
        grid.style.removeProperty("--satrain-db-room");
        change();
        // It lands over the others, not under them.
        for (const cell of held) cell.setAttribute("data-settling", "");
        grid.ownerDocument.defaultView?.setTimeout(() => {
          for (const cell of held) cell.removeAttribute("data-settling");
        }, slideMs(grid));
      }),
  };
}
