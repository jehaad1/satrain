import { KernelNodeBuilder, mergeAttributes, nodeInputRule } from "../../kernel/index.ts";
import { isLine } from "../../placement/join.ts";
import { lineRule } from "../../placement/shortcut.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";
import { insertBlock } from "../behaviors/insert-block.ts";

/** Divider attributes. */
export interface DividerAttrs {
  readonly id: string | null;
}

/** Horizontal rule (`---`). */
export const divider: FeatureDefinition<"divider"> = /* @__PURE__ */ defineFeature({
  id: "divider",
  group: "structure",
  nodes: ["divider"],
  blockAttrs: { types: ["divider"], keys: ["id"] },
  agent: { description: "A horizontal divider.", markdown: "---" },
  extensions: () => [
    KernelNodeBuilder.create({
      name: "divider",
      group: "block",
      atom: true,
      selectable: true,
      parseHTML: () => [{ tag: "hr" }],
      renderHTML: ({ HTMLAttributes }) => ["hr", mergeAttributes(HTMLAttributes)],
      markdownTokenName: "hr",
      parseMarkdown: (_token, helpers) => helpers.createNode("divider"),
      renderMarkdown: () => "---",
      addCommands() {
        return {
          setDivider:
            () =>
            ({ commands, state, dispatch }) =>
              // It never takes the place of what is selected: it goes below it (EC-MED-59).
              state.selection.empty && isLine(state.selection.$from.parent)
                ? commands.insertContent({ type: this.name })
                : insertBlock(this.name)(state, dispatch),
        };
      },
      addInputRules() {
        return [lineRule(nodeInputRule({ find: /^(?:---|—-|___\s|\*\*\*\s)$/, type: this.type }))];
      },
    }),
  ],
});
