import { BLOCK_WORDS } from "../../i18n/blocks.ts";
import { KernelNodeBuilder } from "../../kernel/index.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";

/** Page break attributes. */
export interface PageBreakAttrs {
  readonly id: string | null;
}

const MARKER = /^<!--\s*pagebreak\s*-->\s*$/i;

/** Forced page break for print / PDF / DOCX (a block atom). */
export const pageBreak: FeatureDefinition<"pageBreak"> = /* @__PURE__ */ defineFeature({
  id: "pageBreak",
  words: BLOCK_WORDS,
  group: "structure",
  nodes: ["pageBreak"],
  blockAttrs: { types: ["pageBreak"], keys: ["id"] },
  agent: {
    description: "A forced page break for print and export.",
    markdown: "<!-- pagebreak -->",
  },
  extensions: () => [
    KernelNodeBuilder.create({
      name: "pageBreak",
      group: "block",
      atom: true,
      selectable: true,
      parseHTML: () => [
        { tag: "div.satrain-page-break" },
        { tag: 'div[style*="page-break-after: always"]' },
        { tag: 'div[style*="page-break-after:always"]' },
        { tag: 'div[style*="break-after: page"]' },
      ],
      renderHTML: ({ HTMLAttributes }) => [
        "div",
        { ...HTMLAttributes, class: "satrain-page-break", role: "separator" },
      ],
      markdownTokenName: "html",
      parseMarkdown: (token, helpers) =>
        MARKER.test(token.raw ?? token.text ?? "") ? helpers.createNode("pageBreak") : [],
      renderMarkdown: () => "<!-- pagebreak -->",
    }),
  ],
});
