import { BLOCK_WORDS } from "../../i18n/blocks.ts";
import { KernelExtensionBuilder } from "../../kernel/index.ts";
import { CellSelection, nextCell } from "../../kernel/tables.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";
import { type BlockAttrs, type ColorValue, sanitizeColor } from "../../schema/attrs.ts";
import { tableCellDragPlugin } from "./cell-drag.ts";
import { tableContext } from "./context.ts";
import { tableEdgeSelectionPlugin } from "./edge-selection.ts";
import { tableKeyCommands } from "./keys.ts";
import { cellNode, TableNode, TableRowNode } from "./nodes.ts";
import { tableScopePlugin } from "./scope.ts";
import { tableSelectionEdgesPlugin } from "./selection-edges.ts";
import { tableSteadySelectionPlugin } from "./steady-selection.ts";
import { tableStructureCommands } from "./structure.ts";
import { columnWidthCommands } from "./widths.ts";

/** Options of the table feature. */
export interface TableOptions {
  /** Tables with more cells than this are refused on insert/paste. */
  readonly maxCells: number;
  /** Smallest column width in px (resize and `setColumnWidth` clamp to it). */
  readonly minColumnWidth: number;
  /** Rows created by `insertTable` when none are given. */
  readonly defaultRows: number;
  /** Columns created by `insertTable` when none are given. */
  readonly defaultCols: number;
  /** Row and column handles: press to select, with a menu. The commands behind them stay available when this is off. */
  readonly grips: boolean;
  /** Drag a handle to move its row or column. */
  readonly reorder: boolean;
  /** "+" at the edges: press to add one row or column, drag to add several. */
  readonly addHandles: boolean;
  /** Cell, row and column colors in the menu. */
  readonly colors: boolean;
}

/** Table attributes. */
export type TableAttrs = Pick<BlockAttrs, "id" | "dir">;
/** Cell / header-cell attributes. */
export interface TableCellAttrs {
  readonly colspan: number;
  readonly rowspan: number;
  /** Column widths in px, one per spanned column, or `null` (auto). */
  readonly colwidth: readonly number[] | null;
  readonly align: "left" | "center" | "right" | null;
  readonly background: ColorValue | null;
}

// Blocks a cell may hold. Tables are deliberately absent (EC-TBL-06: no table in a table); `paragraph` is first so
// an empty cell is filled with one.
// module-state-ok: immutable list
const CELL_BLOCKS: readonly (readonly [feature: string, node: string])[] = [
  ["paragraph", "paragraph"],
  ["heading", "heading"],
  ["blockquote", "blockquote"],
  ["bulletList", "bulletList"],
  ["orderedList", "orderedList"],
  ["taskList", "taskList"],
  ["codeBlock", "codeBlock"],
  ["callout", "callout"],
  ["divider", "divider"],
  ["math", "mathBlock"],
  ["island", "island"],
  ["image", "image"],
  ["video", "video"],
  ["audio", "audio"],
  ["file", "file"],
];

const clampSpan = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isInteger(n) && n >= 1 ? Math.min(n, 50) : 1;
};

/** Column widths: finite integers in a sane range, one per spanned column; anything else means "auto". */
function sanitizeWidths(value: unknown, span: number, min: number): number[] | null {
  if (!Array.isArray(value) || value.length !== span) return null;
  const out: number[] = [];
  for (const w of value) {
    if (typeof w !== "number" || !Number.isFinite(w)) return null;
    out.push(Math.max(min, Math.min(2000, Math.round(w))));
  }
  return out;
}

function sanitizeCell(min: number) {
  return (a: Readonly<Record<string, unknown>>): Record<string, unknown> => {
    const colspan = clampSpan(a["colspan"]);
    const align =
      a["align"] === "left" || a["align"] === "center" || a["align"] === "right"
        ? a["align"]
        : null;
    return {
      ...a,
      colspan,
      rowspan: clampSpan(a["rowspan"]),
      colwidth: sanitizeWidths(a["colwidth"], colspan, min),
      align,
      background: sanitizeColor(a["background"]),
    };
  };
}

const IN_CELLS = ["tableCell", "tableHeader"] as const;
/** The keys of a table; every one runs the command of its name. */
const KEYS = {
  tab: {
    keys: ["Tab"],
    description: "Next cell; in the last cell add a row",
    command: "tableTab",
    stage: 3,
    contexts: IN_CELLS,
  },
  shiftTab: {
    keys: ["Shift-Tab"],
    description: "Previous cell; in the first cell leave the table",
    command: "tableShiftTab",
    stage: 3,
    contexts: IN_CELLS,
  },
  rowBelow: {
    keys: ["Mod-Alt-ArrowDown"],
    description: "Insert row below",
    command: "addRowAfter",
    stage: 4,
    contexts: IN_CELLS,
  },
  rowAbove: {
    keys: ["Mod-Alt-ArrowUp"],
    description: "Insert row above",
    command: "addRowBefore",
    stage: 4,
    contexts: IN_CELLS,
  },
  columnAfter: {
    keys: ["Mod-Alt-ArrowRight"],
    description: "Insert column after",
    command: "addColumnAfter",
    stage: 4,
    contexts: IN_CELLS,
  },
  moveRowUp: {
    keys: ["Mod-Alt-Shift-ArrowUp"],
    description: "Move row up",
    command: "moveRowUp",
    stage: 4,
    contexts: IN_CELLS,
  },
  moveRowDown: {
    keys: ["Mod-Alt-Shift-ArrowDown"],
    description: "Move row down",
    command: "moveRowDown",
    stage: 4,
    contexts: IN_CELLS,
  },
  moveColumnBefore: {
    keys: ["Mod-Alt-Shift-ArrowLeft"],
    description: "Move column before",
    command: "moveColumnBefore",
    stage: 4,
    contexts: IN_CELLS,
  },
  moveColumnAfter: {
    keys: ["Mod-Alt-Shift-ArrowRight"],
    description: "Move column after",
    command: "moveColumnAfter",
    stage: 4,
    contexts: IN_CELLS,
  },
  columnBefore: {
    keys: ["Mod-Alt-ArrowLeft"],
    description: "Insert column before",
    command: "addColumnBefore",
    stage: 4,
    contexts: IN_CELLS,
  },
} as const;

/**
 * Tables: our own nodes and rules on top of
 * `prosemirror-tables`: no nested tables, sanitized spans/widths/colors, GFM Markdown when expressible, column widths written by our
 * direction-aware resize controller in the UI layer (the stock resize plugin does nothing in RTL).
 */
export const table: FeatureDefinition<"table", TableOptions> = /* @__PURE__ */ defineFeature({
  id: "table",
  words: BLOCK_WORDS,
  selectionContexts: { table: tableContext },
  group: "structure",
  requires: ["paragraph"],
  nodes: ["table", "tableRow", "tableCell", "tableHeader"],
  options: {
    maxCells: 5000,
    minColumnWidth: 40,
    defaultRows: 3,
    defaultCols: 3,
    grips: true,
    reorder: true,
    addHandles: true,
    colors: true,
  },
  blockAttrs: { types: ["table"], keys: ["id", "dir"] },
  keymap: KEYS,
  agent: {
    markdown: "| Name | Amount |\n| --- | --- |\n| Tea | 2 |",
    description:
      "A grid of rows and columns; cells hold blocks (no nested tables). Header row/column, merged cells, colors.",
    attrs: {
      colspan: "columns spanned",
      rowspan: "rows spanned",
      colwidth: "px widths",
      align: "left|center|right",
      background: "color token",
    },
  },
  fidelity: [
    { format: "markdown", drops: ["colwidth", "colspan", "rowspan", "background", "dir"] },
  ],
  sanitize: {
    nodes: {
      tableCell: (a) => sanitizeCell(40)(a),
      tableHeader: (a) => sanitizeCell(40)(a),
    },
  },
  extensions: (ctx) => {
    const content = `(${CELL_BLOCKS.filter(([feature]) => ctx.enabled.has(feature))
      .map(([, node]) => node)
      .join(" | ")})+`;
    const cellAttrs = {
      background: {
        default: null,
        parseHTML: (el: HTMLElement) => sanitizeColor(el.getAttribute("data-bg")),
        renderHTML: (a: Record<string, unknown>) => {
          const v = a["background"];
          if (typeof v !== "string") return {};
          // Tokens style through `[data-bg]` rules; a custom hex is re-checked here because commands can set attributes without going through the load-time sanitizer.
          return {
            "data-bg": v,
            ...(/^#[0-9a-f]{3,8}$/i.test(v) ? { style: `background-color:${v}` } : {}),
          };
        },
      },
    };
    const minWidth = ctx.options.minColumnWidth;
    return [
      TableNode.extend({
        addAttributes() {
          return {
            id: {
              default: null,
              parseHTML: () => null,
              renderHTML: (a: Record<string, unknown>) => (a["id"] ? { "data-id": a["id"] } : {}),
            },
            dir: {
              default: null,
              parseHTML: (el: HTMLElement) => el.getAttribute("dir"),
              renderHTML: (a: Record<string, unknown>) => (a["dir"] ? { dir: a["dir"] } : {}),
            },
          };
        },
        addCommands() {
          const parent = this.parent?.() ?? {};
          const { maxCells, defaultRows, defaultCols } = ctx.options;
          type Insert = (o?: { rows?: number; cols?: number; withHeaderRow?: boolean }) => unknown;
          const insert = parent["insertTable"] as Insert | undefined; // as-ok: TipTap command factory
          // Refuse before building anything: a 100x100 table is a mistake, not a request (EC-TBL-13).
          const guarded: Insert = (o) => {
            const cells = (o?.rows ?? defaultRows) * (o?.cols ?? defaultCols);
            return cells > maxCells || !insert ? () => false : insert(o);
          };
          // Attributes set through commands skip the load-time sanitizer: clean them here (color, alignment).
          type SetAttr = (name: string, value: unknown) => unknown;
          const setAttr = parent["setCellAttribute"] as SetAttr | undefined; // as-ok: TipTap command factory
          const cleaned: SetAttr = (name, value) => {
            const clean = sanitizeCell(minWidth)({ [name]: value })[name];
            return setAttr ? setAttr(name, clean) : () => false;
          };
          return {
            ...parent,
            setCellAttribute: cleaned,
            insertTable: guarded,
            ...columnWidthCommands(minWidth),
            ...tableStructureCommands(),
            ...tableKeyCommands(),
          } as never; // as-ok: merged command table
        },
      }),
      // The built-in UI flags travel on the table's schema spec (read by `tableContext`). A separate extension: the
      // table node's own `extendNodeSchema` gives every type its `tableRole`.
      KernelExtensionBuilder.create({
        name: "satrainTableUi",
        extendNodeSchema: (extension: { name: string }): Record<string, unknown> =>
          extension.name === "table"
            ? {
                satrainTableUi: {
                  grips: ctx.options.grips,
                  reorder: ctx.options.reorder,
                  addHandles: ctx.options.addHandles,
                  colors: ctx.options.colors,
                },
                satrainCells: { CellSelection, nextCell }, // for Shift with an arrow (`behaviors/arrows.ts`)
              }
            : {},
      }),
      // Above `satrainBehaviors` (900): inside a cell, Tab moves between cells instead of indenting the block.
      KernelExtensionBuilder.create({
        name: "satrainTableKeys",
        priority: 950,
        addKeyboardShortcuts() {
          const e = this.editor;
          // Read `commands` per key press: TipTap binds it to the state at access time.
          const call = (name: string) => (): boolean => {
            const cmds = e.commands as unknown as Record<string, (() => boolean) | undefined>; // as-ok: our own commands
            return cmds[name]?.() ?? false;
          };
          return Object.fromEntries(
            Object.values(KEYS).map(({ keys: [key], command }) => [key, call(command)]),
          );
        },
      }),
      KernelExtensionBuilder.create({
        name: "satrainTableScope",
        addProseMirrorPlugins: () => [
          tableScopePlugin(),
          tableEdgeSelectionPlugin(),
          tableCellDragPlugin(),
          tableSelectionEdgesPlugin(),
        ],
      }),
      // Before every other plugin reads the selection.
      KernelExtensionBuilder.create({
        name: "satrainTableSteadySelection",
        priority: 10_000,
        addProseMirrorPlugins: () => [tableSteadySelectionPlugin()],
      }),
      TableRowNode,
      cellNode("tableHeader", content, cellAttrs),
      cellNode("tableCell", content, cellAttrs),
    ];
  },
});
