import {
  type CommandProps,
  KernelExtensionBuilder,
  type ProseCommand,
  runCommand,
} from "../../kernel/index.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";
import { listItemNode } from "./list-item.ts";
import { bulletListNode, listKind, orderedListNode, taskListNode } from "./list-nodes.ts";
import { taskBox } from "./task-box.ts";
import { taskItemNode } from "./task-item.ts";
import { toggleList } from "./toggle-list.ts";

/** Attributes shared by list containers. */
export interface ListAttrs {
  readonly id: string | null;
  readonly dir: "auto" | "ltr" | "rtl" | null;
}
/** List item attributes. */
export interface ListItemAttrs {
  readonly id: string | null;
  readonly textColor: string | null;
  readonly backgroundColor: string | null;
}
/** Ordered list attributes. */
export interface OrderedListAttrs extends ListAttrs {
  readonly start: number | null;
  /** Letters (`a`, `A`) or Roman numbers (`i`, `I`); `null` for numbers. */
  readonly type?: "a" | "A" | "i" | "I" | null;
}
/** Task item attributes. */
export interface TaskItemAttrs {
  readonly id: string | null;
  readonly checked: boolean;
}
/** Task list options. */
export interface TaskListOptions {
  /** Allow nested task items. */
  readonly nested: boolean;
}

/** Shared list item node (`listItem`): paragraph followed by blocks. */
export const listItem: FeatureDefinition<"listItem"> = /* @__PURE__ */ defineFeature({
  id: "listItem",
  group: "list",
  requires: ["paragraph"],
  nodes: ["listItem"],
  blockAttrs: { types: ["listItem"], keys: ["id", "textColor", "backgroundColor"] },
  keymap: {
    split: {
      keys: ["Enter"],
      description: "Split list item",
      command: "splitListItem",
      stage: 4,
      contexts: ["listItem"],
    },
    sink: {
      keys: ["Tab"],
      description: "Indent list item",
      command: "sinkListItem",
      stage: 4,
      contexts: ["listItem"],
    },
    lift: {
      keys: ["Shift-Tab"],
      description: "Outdent list item",
      command: "liftListItem",
      stage: 4,
      contexts: ["listItem"],
    },
  },
  extensions: () => [listItemNode],
});

/** Our own way of turning lines into items and back (`toggle-list.ts`), under the name TipTap gives it. */
const toggled = (
  list: string,
  command: string,
  key: string,
): ReturnType<typeof KernelExtensionBuilder.create> =>
  KernelExtensionBuilder.create({
    name: `${list}Toggle`,
    priority: 50, // after the list itself, so this command is the one that counts
    addCommands() {
      return {
        [command]:
          () =>
          ({ tr, state }: CommandProps) => {
            const type = state.schema.nodes[list];
            return type !== undefined && toggleList(tr, type);
          },
      } as never; // as-ok: the command's name is the caller's
    },
    addKeyboardShortcuts() {
      return { [key]: () => runCommand(this.editor, command) };
    },
  });

/** Bulleted list. */
export const bulletList: FeatureDefinition<"bulletList"> = /* @__PURE__ */ defineFeature({
  id: "bulletList",
  group: "list",
  requires: ["listItem"],
  nodes: ["bulletList"],
  blockAttrs: { types: ["bulletList"], keys: ["id", "dir"] },
  keymap: {
    toggle: { keys: ["Mod-Shift-8"], description: "Bulleted list", command: "toggleBulletList" },
  },
  agent: {
    description: "A bulleted list of list items.",
    markdown: "- One\n- Two\n  - Inside two",
  },
  extensions: () => [bulletListNode, toggled("bulletList", "toggleBulletList", "Mod-Shift-8")],
});

/** Numbered list. */
export const orderedList: FeatureDefinition<"orderedList"> = /* @__PURE__ */ defineFeature({
  id: "orderedList",
  group: "list",
  requires: ["listItem"],
  nodes: ["orderedList"],
  blockAttrs: { types: ["orderedList"], keys: ["id", "dir"] },
  keymap: {
    toggle: { keys: ["Mod-Shift-7"], description: "Numbered list", command: "toggleOrderedList" },
  },
  agent: {
    description: "A numbered list.",
    attrs: { start: "first number (default 1)" },
    markdown: "1. First\n2. Second",
  },
  // Letters and Roman numbers are nothing that Markdown knows.
  fidelity: [{ format: "markdown", drops: ["type"] }],
  sanitize: {
    nodes: {
      orderedList: (a) => {
        const n = Number(a["start"]);
        const start = Number.isInteger(n) && n >= 0 && n <= 1_000_000 ? n : 1;
        return { ...a, start, type: listKind(a["type"]) };
      },
    },
  },
  extensions: () => [orderedListNode, toggled("orderedList", "toggleOrderedList", "Mod-Shift-7")],
});

/** `Mod-Enter` in a task checks and unchecks it. */
const taskModEnter: ProseCommand = (state, dispatch) => {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const node = $from.node(d);
    if (node.type.name !== "taskItem") continue;
    dispatch?.(
      state.tr.setNodeAttribute($from.before(d), "checked", node.attrs["checked"] !== true),
    );
    return true;
  }
  return false;
};

/** Checklist with task items. */
export const taskList: FeatureDefinition<"taskList", TaskListOptions> =
  /* @__PURE__ */ defineFeature({
    id: "taskList",
    group: "list",
    requires: ["paragraph"],
    nodes: ["taskList", "taskItem"],
    options: { nested: true },
    blockAttrs: {
      types: ["taskList", "taskItem"],
      keys: ["id"],
    },
    keymap: {
      toggle: { keys: ["Mod-Shift-9"], description: "Task list", command: "toggleTaskList" },
    },
    agent: {
      description: "A checklist.",
      attrs: { checked: "boolean on taskItem" },
      markdown: "- [ ] To do\n- [x] Done",
    },
    sanitize: { nodes: { taskItem: (a) => ({ ...a, checked: a["checked"] === true }) } },
    extensions: (ctx) => {
      ctx.services.provide("taskModEnter", taskModEnter);
      return [
        taskListNode,
        toggled("taskList", "toggleTaskList", "Mod-Shift-9"),
        taskItemNode({
          nested: ctx.options.nested,
          // The box is named by the task's own line, in the editor's language (not its sub-tasks run together).
          label: (own) =>
            own
              ? ctx.t.t("task.checkbox", { text: own.slice(0, 120) })
              : ctx.t.t("task.checkboxEmpty"),
        }),
        taskBox(),
      ];
    },
  });
