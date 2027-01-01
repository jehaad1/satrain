import { BLOCK_WORDS } from "../../i18n/blocks.ts";
import { createBoxMarkdown, KernelNodeBuilder, mergeAttributes } from "../../kernel/index.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";
import type { BlockAttrs } from "../../schema/attrs.ts";
import {
  addLayoutColumn,
  equalizeLayoutColumns,
  insertColumns,
  removeLayoutColumn,
  setLayoutColumnWidths,
} from "./commands.ts";

/** Columns attributes. */
export interface ColumnsAttrs extends Pick<BlockAttrs, "id"> {
  readonly gap: "sm" | "md" | "lg" | null;
}
/** Column attributes. */
export interface ColumnAttrs {
  /** Relative weight (flex-grow); sums are normalized. `null` = 1. */
  readonly width: number | null;
}

const columnsSpec = createBoxMarkdown("columns", ["gap"]);
const columnSpec = createBoxMarkdown("column", ["width"]);

/** 2–5 side-by-side columns of blocks. */
export const columns: FeatureDefinition<"columns"> = /* @__PURE__ */ defineFeature({
  id: "columns",
  words: BLOCK_WORDS,
  group: "structure",
  requires: ["paragraph"],
  nodes: ["columns", "column"],
  blockAttrs: { types: ["columns"], keys: ["id"] },
  agent: {
    markdown: ":::columns\n\n:::column\n\nLeft\n\n:::\n\n:::column\n\nRight\n\n:::\n\n:::",
    description: "2–5 side-by-side columns; each column holds blocks.",
    attrs: { gap: "sm|md|lg or null", width: "relative weight on a column (default 1)" },
  },
  sanitize: {
    nodes: {
      columns: (a) => ({
        ...a,
        gap: a["gap"] === "sm" || a["gap"] === "md" || a["gap"] === "lg" ? a["gap"] : null,
      }),
      column: (a) => {
        const w = Number(a["width"]);
        return { ...a, width: Number.isFinite(w) && w > 0 ? Math.min(w, 100) : null };
      },
    },
  },
  extensions: () => [
    KernelNodeBuilder.create({
      name: "columns",
      group: "block",
      content: "column{2,5}",
      isolating: true,
      addCommands: () => ({
        insertColumns,
        addLayoutColumn,
        removeLayoutColumn,
        setLayoutColumnWidths,
        equalizeLayoutColumns,
      }),
      addAttributes() {
        return {
          gap: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute("data-gap"),
            renderHTML: (a: Record<string, unknown>) =>
              a["gap"] ? { "data-gap": String(a["gap"]) } : {},
          },
        };
      },
      parseHTML: () => [{ tag: "div.satrain-columns" }],
      renderHTML: ({ HTMLAttributes }) => [
        "div",
        mergeAttributes(HTMLAttributes, { class: "satrain-columns" }),
        0,
      ],
      markdownTokenName: "columns",
      markdownTokenizer: columnsSpec.markdownTokenizer,
      parseMarkdown: columnsSpec.parseMarkdown,
      renderMarkdown: columnsSpec.renderMarkdown,
    }),
    KernelNodeBuilder.create({
      name: "column",
      content: "block+",
      isolating: true,
      selectable: false,
      addAttributes() {
        return {
          width: {
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute("data-width"),
            renderHTML: (a: Record<string, unknown>) => {
              const width = Number(a["width"]);
              return width > 0 ? { "data-width": String(width), style: `flex-grow:${width}` } : {};
            },
          },
        };
      },
      parseHTML: () => [{ tag: "div.satrain-column" }],
      renderHTML: ({ HTMLAttributes }) => [
        "div",
        mergeAttributes(HTMLAttributes, { class: "satrain-column" }),
        0,
      ],
      markdownTokenName: "column",
      markdownTokenizer: columnSpec.markdownTokenizer,
      parseMarkdown: columnSpec.parseMarkdown,
      renderMarkdown: columnSpec.renderMarkdown,
    }),
  ],
});
