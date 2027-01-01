import { type JSONContent, KernelNodeBuilder, mergeAttributes } from "../../kernel/index.ts";
import { listRule } from "../../placement/shortcut.ts";
import { boxOf, itemBlocks } from "./markdown-items.ts";

const KIND: Readonly<Record<string, string>> = {
  "upper-roman": "I",
  "lower-roman": "i",
  "upper-alpha": "A",
  "upper-latin": "A",
  "lower-alpha": "a",
  "lower-latin": "a",
};
const kindOf = (el: Element | null): string | null =>
  KIND[/list-style-type\s*:\s*([a-z-]+)/i.exec(el?.getAttribute("style") ?? "")?.[1] ?? ""] ?? null;

/** Letters or Roman numbers (`type` of `<ol>`), or `null` for numbers. */
export const listKind = (type: unknown): string | null =>
  typeof type === "string" && /^[aAiI]$/.test(type) ? type : null;

/**
 * Written here rather than taken from TipTap's extension. That one reads Markdown with rules of its own, in which any
 * one or two letters with a dot begin a list: "Dr. Who" lost its first word, and code in an item got one more space
 * each time. The parser knows numbered lists by itself.
 */
export const orderedListNode: ReturnType<typeof KernelNodeBuilder.create> =
  /* @__PURE__ */ KernelNodeBuilder.create({
    name: "orderedList",
    group: "block list",
    content: "listItem+",
    addAttributes: () => ({
      start: {
        default: 1,
        parseHTML: (el: HTMLElement) => Number.parseInt(el.getAttribute("start") ?? "1", 10),
      },
      // Google Docs and Word say it with a style, on the list or on its items.
      type: {
        default: null,
        parseHTML: (el: HTMLElement) =>
          listKind(el.getAttribute("type")) ?? kindOf(el) ?? kindOf(el.querySelector("li")),
      },
    }),
    parseHTML: () => [{ tag: "ol" }],
    renderHTML: ({ HTMLAttributes: { start, type, ...rest } }) => [
      "ol",
      mergeAttributes(rest, start === 1 ? {} : { start }, listKind(type) ? { type } : {}),
      0,
    ],
    markdownTokenName: "list",
    parseMarkdown: (token, h) =>
      token.type === "list" && token["ordered"]
        ? h.createNode(
            "orderedList",
            { start: Number(token["start"]) },
            h.parseChildren(token.items ?? []),
          )
        : [],
    renderMarkdown: (node, h) => h.renderChildren(node.content ?? [], "\n"),
    markdownOptions: { indentsContent: true },
    addInputRules() {
      return [listRule(/^(\d+)[.)]\s$/, this.type)];
    },
  });

/** The bulleted list, beside it: the same without numbers. */
export const bulletListNode: ReturnType<typeof KernelNodeBuilder.create> =
  /* @__PURE__ */ KernelNodeBuilder.create({
    name: "bulletList",
    group: "block list",
    content: "listItem+",
    parseHTML: () => [{ tag: "ul" }],
    renderHTML: ({ HTMLAttributes }) => ["ul", mergeAttributes(HTMLAttributes), 0],
    markdownTokenName: "list",
    parseMarkdown: (token, h) =>
      token.type === "list" && !token["ordered"]
        ? h.createNode("bulletList", {}, h.parseChildren(token.items ?? []))
        : [],
    renderMarkdown: (node, h) => h.renderChildren(node.content ?? [], "\n"),
    markdownOptions: { indentsContent: true },
    addInputRules() {
      return [listRule(/^\s*([-+*])\s$/, this.type)];
    },
  });

/**
 * The list of tasks. Written here rather than taken from TipTap's extension: that one reads Markdown a second time by
 * rules of its own, though the parser knows tasks. A list with and without boxes becomes one list for each run of them.
 */
export const taskListNode: ReturnType<typeof KernelNodeBuilder.create> =
  /* @__PURE__ */ KernelNodeBuilder.create({
    name: "taskList",
    priority: 101, // asked before the bulleted list
    group: "block list",
    content: "taskItem+",
    parseHTML: () => [{ tag: 'ul[data-type="taskList"]', priority: 51 }],
    renderHTML: ({ HTMLAttributes }) => [
      "ul",
      mergeAttributes(HTMLAttributes, { "data-type": "taskList" }),
      0,
    ],
    markdownTokenName: "list",
    parseMarkdown: (token, h) => {
      const lists: { type: string; content: JSONContent[] }[] = [];
      if (token.type !== "list" || token["ordered"] || !token.items?.some((i) => boxOf(i) !== null))
        return [];
      for (const item of token.items) {
        const checked = boxOf(item);
        const type = checked === null ? "bulletList" : "taskList";
        if (lists.at(-1)?.type !== type) lists.push({ type, content: [] });
        const content = itemBlocks(item, h);
        lists
          .at(-1)
          ?.content.push(
            checked === null
              ? { type: "listItem", content }
              : { type: "taskItem", attrs: { checked }, content },
          );
      }
      return lists;
    },
    renderMarkdown: (node, h) => h.renderChildren(node.content ?? [], "\n"),
    markdownOptions: { indentsContent: true },
    addInputRules() {
      return [listRule(/^\s*\[([ x]?)\]\s$/, this.type)];
    },
  });
