import type { ActiveState, SatrainEditor } from "@satrain/core";
import type { ReactNode } from "react";
import { withAllMessages } from "../i18n/all-messages.ts";
import type { IconName } from "./icon.tsx";

/** Ids of the built-in toolbar items. */
export type ToolbarItemId =
  | "bold"
  | "italic"
  | "underline"
  | "strike"
  | "code"
  | "highlight"
  | "subscript"
  | "superscript"
  | "link"
  | "clearFormatting"
  | "heading"
  | "turnInto"
  | "align"
  | "colors"
  | "textColor"
  | "fontSize"
  | "fontFamily"
  | "highlightColor"
  | "bulletList"
  | "orderedList"
  | "taskList"
  | "blockquote"
  | "codeBlock"
  | "divider"
  | "comment"
  | "undo"
  | "redo";

/** Items that are menus of their own (components), not plain buttons. */
export type ToolbarMenuId =
  | "heading"
  | "turnInto"
  | "align"
  | "colors"
  | "textColor"
  | "highlightColor"
  | "fontSize"
  | "fontFamily";

/** Separator token for item lists. */
export type ToolbarToken = ToolbarItemId | "|";

/** How one toolbar button behaves. */
export interface ToolbarItemSpec {
  readonly icon: IconName;
  /** Translation key of the accessible name. */
  readonly label: Parameters<SatrainEditor["t"]["t"]>[0];
  readonly feature: string;
  readonly shortcut?: string;
  readonly mirror?: boolean;
  /** Toggle state; `undefined` = a plain action. */
  readonly pressed?: (s: ActiveState) => boolean;
  readonly run: (e: SatrainEditor, ui: { openLink(): void }) => boolean;
  readonly can?: (e: SatrainEditor, s: ActiveState) => boolean;
}

/**
 * A button of your own in a toolbar (`<Editor toolbar={[…]}>`, `<Toolbar items>`, `ui.bubble.items`).
 *
 * @example
 * <Editor toolbar={["bold", "|", { id: "sign", label: "Signature", icon: "sparkles", run: sign }]} />
 * @since 0.1.0
 */
export interface ToolbarCustomItem extends Omit<ToolbarItemSpec, "icon" | "label" | "feature"> {
  readonly id: string;
  /** The accessible name and tooltip, in the reader's language. */
  readonly label: string;
  readonly icon?: IconName;
  /** Your own drawing instead of a built-in icon. */
  readonly glyph?: ReactNode;
  /** Only while this feature is on. */
  readonly feature?: string;
}

/** Built-in items (everything except the heading menu, which is a component of its own). */
export const TOOLBAR_ITEMS: Readonly<
  Record<Exclude<ToolbarItemId, ToolbarMenuId>, ToolbarItemSpec>
> = {
  bold: {
    icon: "bold",
    label: "mark.bold",
    feature: "bold",
    shortcut: "Mod-b",
    pressed: (s) => s.marks.includes("bold"),
    run: (e) => e.commands.toggleBold(),
  },
  italic: {
    icon: "italic",
    label: "mark.italic",
    feature: "italic",
    shortcut: "Mod-i",
    pressed: (s) => s.marks.includes("italic"),
    run: (e) => e.commands.toggleItalic(),
  },
  underline: {
    icon: "underline",
    label: "mark.underline",
    feature: "underline",
    shortcut: "Mod-u",
    pressed: (s) => s.marks.includes("underline"),
    run: (e) => e.commands.toggleUnderline(),
  },
  strike: {
    icon: "strike",
    label: "mark.strike",
    feature: "strike",
    shortcut: "Mod-Shift-s",
    pressed: (s) => s.marks.includes("strike"),
    run: (e) => e.commands.toggleStrike(),
  },
  code: {
    icon: "code",
    label: "mark.code",
    feature: "code",
    shortcut: "Mod-e",
    pressed: (s) => s.marks.includes("code"),
    run: (e) => e.commands.toggleCode(),
  },
  highlight: {
    icon: "highlight",
    label: "mark.highlight",
    feature: "highlight",
    shortcut: "Mod-Shift-h",
    pressed: (s) => s.marks.includes("highlight"),
    run: (e) => e.commands.toggleHighlight(),
  },
  clearFormatting: {
    icon: "clear-format",
    label: "blockMenu.clearFormatting",
    feature: "behaviors",
    shortcut: "Mod-\\",
    run: (e) => e.commands.clearFormatting(),
    can: (e) => e.can().clearFormatting(),
  },
  subscript: {
    icon: "subscript",
    label: "mark.subscript",
    feature: "subscript",
    shortcut: "Mod-,",
    pressed: (s) => s.marks.includes("subscript"),
    run: (e) => e.commands.toggleSubscript(),
  },
  superscript: {
    icon: "superscript",
    label: "mark.superscript",
    feature: "superscript",
    shortcut: "Mod-.",
    pressed: (s) => s.marks.includes("superscript"),
    run: (e) => e.commands.toggleSuperscript(),
  },
  link: {
    icon: "link",
    label: "mark.link",
    feature: "link",
    shortcut: "Mod-k",
    pressed: (s) => s.marks.includes("link"),
    run: (_e, ui) => {
      ui.openLink();
      return true;
    },
  },
  bulletList: {
    icon: "list-bullet",
    label: "block.bulletList",
    feature: "bulletList",
    shortcut: "Mod-Shift-8",
    pressed: (s) => s.lists[0] === "bulletList",
    run: (e) => e.commands.toggleBulletList(),
  },
  orderedList: {
    icon: "list-ordered",
    label: "block.orderedList",
    feature: "orderedList",
    shortcut: "Mod-Shift-7",
    pressed: (s) => s.lists[0] === "orderedList",
    run: (e) => e.commands.toggleOrderedList(),
  },
  taskList: {
    icon: "list-check",
    label: "block.taskList",
    feature: "taskList",
    shortcut: "Mod-Shift-9",
    pressed: (s) => s.lists[0] === "taskList",
    run: (e) => e.commands.toggleTaskList(),
  },
  blockquote: {
    icon: "quote",
    label: "block.blockquote",
    feature: "blockquote",
    shortcut: "Mod-Shift-b",
    run: (e) => e.commands.toggleBlockquote(),
    pressed: (s) => s.blockType === "blockquote",
  },
  codeBlock: {
    icon: "code-block",
    label: "block.codeBlock",
    feature: "codeBlock",
    shortcut: "Mod-Alt-c",
    pressed: (s) => s.blockType === "codeBlock",
    run: (e) => e.commands.toggleCodeBlock(),
  },
  divider: {
    icon: "divider",
    label: "block.divider",
    feature: "divider",
    run: (e) => e.commands.setDivider(),
  },
  comment: {
    icon: "comment",
    label: "comment.add",
    feature: "comment",
    shortcut: "Mod-Alt-m",
    mirror: true,
    run: (e) => {
      e.comments.request();
      return true;
    },
    can: (e) => e.comments.canComment() && !e.selection.range().blank,
  },
  undo: {
    icon: "undo",
    label: "history.undo",
    feature: "history",
    shortcut: "Mod-z",
    mirror: true,
    run: (e) => e.commands.undo(),
    can: (_e, s) => s.canUndo,
  },
  redo: {
    icon: "redo",
    label: "history.redo",
    feature: "history",
    shortcut: "Mod-Shift-z",
    mirror: true,
    run: (e) => e.commands.redo(),
    can: (_e, s) => s.canRedo,
  },
};

/** Is this item a menu component (the id is also its feature id)? */
export const isMenuId = (id: ToolbarItemId): id is ToolbarMenuId =>
  id === "heading" ||
  id === "turnInto" ||
  id === "align" ||
  id === "colors" ||
  id === "textColor" ||
  id === "highlightColor" ||
  id === "fontSize" ||
  id === "fontFamily";

/** The feature a menu item needs (the highlight color menu is the highlight feature's). */
export const menuFeature = (id: ToolbarMenuId): string =>
  id === "highlightColor"
    ? "highlight"
    : id === "turnInto" || id === "align"
      ? "behaviors"
      : id === "colors"
        ? "textColor"
        : id;

/** The default toolbar for a feature set: only what the editor supports, in a stable, grouped order. */
export function defaultToolbar(
  features: ReadonlySet<string>,
  options: { readonly comments?: boolean } = {},
): readonly ToolbarToken[] {
  const groups: readonly (readonly ToolbarItemId[])[] = [
    ["undo", "redo"],
    ["heading", "fontFamily", "fontSize"],
    [
      "bold",
      "italic",
      "underline",
      "strike",
      "code",
      "textColor",
      "highlightColor",
      "link",
      "clearFormatting",
    ],
    ["align"],
    ["bulletList", "orderedList", "taskList", "blockquote", "codeBlock"],
    ...(options.comments ? [["comment"] as const] : []),
  ];
  const out: ToolbarToken[] = [];
  for (const group of groups) {
    const present = group.filter((id) =>
      isMenuId(id) ? features.has(menuFeature(id)) : features.has(TOOLBAR_ITEMS[id].feature),
    );
    if (present.length === 0) continue;
    if (out.length > 0) out.push("|");
    out.push(...present);
  }
  return out;
}

/** A button's behavior and its name in the editor's language, whether it is built in or the host's own. */
export const controlOf = (
  editor: SatrainEditor,
  item: Exclude<ToolbarItemId, ToolbarMenuId> | ToolbarCustomItem,
): ToolbarCustomItem =>
  typeof item === "string"
    ? {
        ...TOOLBAR_ITEMS[item],
        id: item,
        label: withAllMessages(editor.t).t(TOOLBAR_ITEMS[item].label),
      }
    : item;

/** Is the feature this control needs on? */
export const isOffered = (editor: SatrainEditor, item: ToolbarCustomItem): boolean =>
  item.feature === undefined || editor.features.has(item.feature);

/**
 * What the selection toolbar can hold: any toolbar item, your own buttons, `"|"` between groups, and `more` (a list with
 * whatever is not shown: the rest of the styles, the font and its size, clear formatting).
 *
 * @since 0.1.0
 */
export type BubbleItem = ToolbarItemId | "|" | "more" | ToolbarCustomItem;
