import {
  getRenderedAttributes,
  KernelNodeBuilder,
  mergeAttributes,
  type NodeViewRenderer,
  type ProseNode,
} from "../../kernel/index.ts";
import { writeItem } from "./markdown-items.ts";

/** What the task item needs from its feature. */
export interface TaskItemOptions {
  /** Allow blocks (and lists) under the task's own line. */
  readonly nested: boolean;
  /** The name of the box for a screen reader. */
  readonly label: (own: string) => string;
}

/** Read by screen readers only. */
const HIDDEN =
  "position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0";

/**
 * The task in the page: the box, then its content. The box shows what the document says; `taskBox` records a
 * tick (EC-LST-13).
 */
const taskView =
  ({ label }: TaskItemOptions): NodeViewRenderer =>
  ({ node, view, HTMLAttributes, editor }) => {
    const { ownerDocument } = view.dom; // the editor itself has no view yet
    const dom = ownerDocument.createElement("li");
    const head = ownerDocument.createElement("label");
    const box = ownerDocument.createElement("input");
    const name = ownerDocument.createElement("span");
    const contentDOM = ownerDocument.createElement("div");
    let current = node;
    let shown: readonly string[] = [];
    const show = (attributes: Record<string, unknown>): void => {
      const checked = current.attrs["checked"] === true;
      box.checked = checked;
      const text = label(current.firstChild?.textContent.trim() ?? "");
      box.setAttribute("aria-label", text);
      name.textContent = text;
      const next = Object.entries({ ...attributes, "data-checked": checked }).filter(
        ([, value]) => value !== null && value !== undefined,
      );
      for (const key of shown) if (!next.some(([k]) => k === key)) dom.removeAttribute(key);
      for (const [key, value] of next) dom.setAttribute(key, String(value));
      shown = next.map(([key]) => key);
    };
    head.contentEditable = "false";
    name.style.cssText = HIDDEN;
    box.type = "checkbox";
    box.addEventListener("mousedown", (event) => event.preventDefault());
    head.append(box, name);
    dom.append(head, contentDOM);
    show(HTMLAttributes);
    return {
      dom,
      contentDOM,
      update(updated: ProseNode) {
        if (updated.type !== current.type) return false;
        current = updated;
        show(getRenderedAttributes(updated, editor.extensionManager.attributes));
        return true;
      },
    };
  };

/**
 * The task item node. Written here rather than taken from TipTap's extension, which brings a second set of rules for
 * Delete and ticks its box before it knows whether the document took the change.
 */
export const taskItemNode = (
  options: TaskItemOptions,
): ReturnType<typeof KernelNodeBuilder.create> =>
  KernelNodeBuilder.create({
    name: "taskItem",
    content: options.nested ? "paragraph block*" : "paragraph+",
    defining: true,
    addAttributes: () => ({
      checked: {
        default: false,
        keepOnSplit: false,
        parseHTML: (el: HTMLElement) =>
          /^(true)?$/.test(el.getAttribute("data-checked") ?? "false"),
        // In words: `false` as a value would be left out of the HTML, and a saved page would not know the task.
        renderHTML: (a: Record<string, unknown>) => ({
          "data-checked": String(a["checked"] === true),
        }),
      },
    }),
    parseHTML: () => [
      {
        tag: 'li[data-type="taskItem"]',
        priority: 51,
        // Its own HTML has the words beside the box. In a list from elsewhere a `div` is a block of the item.
        contentElement: (el: HTMLElement) => {
          const beside =
            el.querySelector(":scope > label > input")?.parentElement?.nextElementSibling;
          return beside?.tagName === "DIV" ? (beside as HTMLElement) : el; // as-ok: a `div` is one
        },
      },
    ],
    renderHTML: ({ node, HTMLAttributes }) => [
      "li",
      mergeAttributes(HTMLAttributes, { "data-type": "taskItem" }),
      [
        "label",
        ["input", { type: "checkbox", checked: node.attrs["checked"] ? "checked" : null }],
        ["span"],
      ],
      ["div", 0],
    ],
    renderMarkdown: (node, h) =>
      writeItem(node, h, `- [${node.attrs?.["checked"] ? "x" : " "}] `, {
        indent: h.indent(""),
        isBox: true,
      }),
    addKeyboardShortcuts() {
      return {
        Enter: () => this.editor.commands.splitListItem(this.name),
      };
    },
    addNodeView: () => taskView(options),
  });
