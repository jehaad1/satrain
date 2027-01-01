import { KernelNodeBuilder, mergeAttributes } from "../../kernel/index.ts";
import { itemWithWords, writeItem } from "./markdown-items.ts";

/**
 * The item of bulleted and numbered lists. Written here rather than taken from TipTap's extension, which brings a second
 * set of rules for Delete and its own copy of the numbered list's markers.
 */
export const listItemNode: ReturnType<typeof KernelNodeBuilder.create> =
  /* @__PURE__ */ KernelNodeBuilder.create({
    name: "listItem",
    content: "paragraph block*",
    defining: true,
    parseHTML: () => [{ tag: "li" }],
    renderHTML: ({ HTMLAttributes }) => ["li", mergeAttributes(HTMLAttributes), 0],
    markdownTokenName: "list_item",
    parseMarkdown: (token, h) => {
      if (token.type !== "list_item") return [];
      return { type: "listItem", content: itemWithWords(token, h) };
    },
    renderMarkdown: (node, h, ctx) => {
      const numbered = ctx?.parentType === "orderedList";
      const parent = ctx?.meta?.["parentAttrs"];
      const marker = numbered ? `${(parent?.start ?? 1) + (ctx?.index ?? 0)}. ` : "- ";
      // Under a number the blocks stand below its first word, or a reader takes them for the text behind the list.
      const indent = numbered ? " ".repeat(marker.length) : h.indent("");
      return writeItem(node, h, marker, { indent });
    },
    addKeyboardShortcuts() {
      return {
        Enter: () => this.editor.commands.splitListItem(this.name),
        Tab: () => this.editor.commands.sinkListItem(this.name),
        "Shift-Tab": () => this.editor.commands.liftListItem(this.name),
      };
    },
  });
