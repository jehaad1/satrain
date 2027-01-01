import type { BlockId, ColorToken, SatrainEditor } from "@satrain/core";
import type { ComponentProps, ComponentType, ReactNode } from "react";
import type { BlockGroup, BlockItem } from "../blocks/catalog.ts";
import type { CommandItem } from "../commands/commands.ts";
import type { BubbleToolbar } from "../ui/bubble-toolbar.tsx";
import type { IconName } from "../ui/icon.tsx";
import type { LinkPopover } from "../ui/link-popover.tsx";
import type { MobileToolbar } from "../ui/mobile-toolbar.tsx";
import type { ToolbarProps } from "../ui/toolbar.tsx";
import type { BubbleItem, ToolbarCustomItem } from "../ui/toolbar-items.ts";

/**
 * A row of your own in the `/` menu (and, through it, in the command palette).
 *
 * @example
 * const signature: HostBlockItem = {
 *   id: "signature",
 *   title: "Signature",
 *   icon: "sparkles",
 *   run: (e) => e.commands.insertText("Ada Lovelace"),
 * };
 * @since 0.1.0
 */
export interface HostBlockItem
  extends Omit<BlockItem, "title" | "label" | "labelParams" | "feature" | "icon" | "keywords"> {
  /** The name shown, in the reader's language. */
  readonly title: string;
  readonly icon?: IconName;
  /** Your own drawing instead of a built-in icon. */
  readonly glyph?: ReactNode;
  /** Extra search terms, any language. */
  readonly keywords?: readonly string[];
  /** Only while this feature is on. */
  readonly feature?: string;
}

/**
 * An action of your own in the block menu.
 *
 * @since 0.1.0
 */
export interface HostBlockAction {
  readonly id: string;
  /** The name shown, in the reader's language. */
  readonly label: string;
  readonly icon?: IconName;
  readonly glyph?: ReactNode;
  readonly hint?: string;
  /** Leave it out for some blocks. */
  when?(block: BlockId, editor: SatrainEditor): boolean;
  run(block: BlockId, editor: SatrainEditor): void;
}

/**
 * The colors of every color menu: words, highlights, blocks and table cells.
 *
 * @example
 * <Editor ui={{ colors: { add: [{ value: "#0f766e", label: "Brand" }], remove: ["magenta"] } }} />
 * @since 0.1.0
 */
export interface ColorChoices {
  /** Your own colors, after the built-in ones: six hex digits, and the name in the reader's language. */
  readonly add?: readonly { readonly value: `#${string}`; readonly label: string }[];
  /** Built-in colors to leave out. Text that has one keeps it. */
  readonly remove?: readonly Exclude<ColorToken, "default">[];
}

/**
 * What the editor's menus offer: add rows, take rows away, change their order. Nothing here is a fork, so new built-in
 * rows still arrive with an update.
 *
 * @example
 * <Editor ui={{ slash: { add: [signature], remove: ["video"], order: ["lists", "text"] } }} />
 * @since 0.1.0
 */
export interface EditorUI {
  readonly slash?: {
    readonly add?: readonly HostBlockItem[];
    /** Ids of built-in rows ({@link BlockItem.id}). */
    readonly remove?: readonly string[];
    /** Groups from the top; those left out follow in their usual order. */
    readonly order?: readonly BlockGroup[];
  };
  readonly blockMenu?: {
    readonly add?: readonly HostBlockAction[];
    /** Ids of built-in rows: `duplicate`, `copyLink`, `moveUp`, `m-turn`, `m-color`, `m-lang`, `lock`, `delete`… */
    readonly remove?: readonly string[];
  };
  readonly bubble?: {
    /** Buttons, menus, `"|"` between groups and `more` for the rest, in order. */
    readonly items?: readonly BubbleItem[];
    /** Buttons in front of all of them. */
    readonly add?: readonly ToolbarCustomItem[];
  };
  readonly palette?: { readonly add?: readonly CommandItem[] };
  readonly colors?: ColorChoices;
}

/**
 * Class names for the editor's parts (Tailwind and friends). They are added next to the documented `satrain-*` classes.
 *
 * @example
 * <Editor classNames={{ content: "max-w-3xl", toolbar: "border-0" }} />
 * @since 0.1.0
 */
export interface EditorClassNames {
  readonly root?: string;
  readonly editor?: string;
  readonly toolbar?: string;
  readonly content?: string;
  readonly statusBar?: string;
  readonly bubble?: string;
  readonly slash?: string;
  readonly blockMenu?: string;
  readonly handle?: string;
  readonly mobileToolbar?: string;
}

/** What a slot is given: a node, or a function of the editor. */
export type EditorSlot = ReactNode | ((editor: SatrainEditor) => ReactNode);

/**
 * Places for your own controls inside the editor's frame, in reading order.
 *
 * @example
 * <Editor slots={{ header: <DocumentTitle />, footer: (editor) => <Reactions editor={editor} /> }} />
 * @since 0.1.0
 */
export interface EditorSlots {
  /** Above everything, the toolbar included. */
  readonly header?: EditorSlot;
  /** Between the toolbar and the text. */
  readonly beforeContent?: EditorSlot;
  /** Right under the text. */
  readonly afterContent?: EditorSlot;
  /** Under everything, the status bar included. */
  readonly footer?: EditorSlot;
}

/** A part of the editor: a component of yours, or `null` to leave it out. */
type Part<P = object> = ComponentType<P> | null;

/**
 * Your own components in place of the editor's parts; `null` leaves a part out. Each one is rendered where the built-in
 * one would be, only when that part is on, and reads the editor from {@link useEditorContext}. The built-in parts are
 * exported too, so yours can be a frame around one of them.
 *
 * @example
 * <Editor statusBar components={{ StatusBar: () => <MyCounts editor={useEditor()} />, BlockHandle: null }} />
 * @since 0.1.0
 */
export interface EditorComponents {
  readonly Toolbar?: Part<ToolbarProps>;
  readonly StatusBar?: Part;
  readonly FindBar?: Part;
  /** The toolbar over selected words. */
  readonly BubbleToolbar?: Part<ComponentProps<typeof BubbleToolbar>>;
  /** The bar above the keyboard of a phone. */
  readonly MobileToolbar?: Part<ComponentProps<typeof MobileToolbar>>;
  /** The card that writes and changes a link. */
  readonly LinkPopover?: Part<ComponentProps<typeof LinkPopover>>;
  /** The `/` menu. */
  readonly SlashMenu?: Part;
  /** The menu of people, pages, days and emoji. */
  readonly InlineMenu?: Part;
  /** The grip and the plus beside a block. */
  readonly BlockHandle?: Part;
  readonly BlockMenu?: Part;
  /** The language and copy buttons of code, the icon of a callout. */
  readonly BlockTools?: Part;
  /** The line between two columns that makes them wider and narrower. */
  readonly ColumnLine?: Part;
  /** The toolbar of a table. */
  readonly TableControls?: Part;
  /** The grips of rows and columns and the bars that add more. */
  readonly TableGrips?: Part;
  /** The toolbar of a picture, a film or a file. */
  readonly MediaControls?: Part<{ readonly docked?: boolean }>;
  readonly UploadTray?: Part;
  /** Asks whether a pasted address stays a link or becomes a card. */
  readonly UrlPasteMenu?: Part;
  /** Asks for the address of an embed. */
  readonly UrlPrompt?: Part;
  /** The people who are here and whether the page is saved. */
  readonly Together?: Part<{ readonly status?: boolean }>;
  readonly CommentsButton?: Part;
  /** Writes a comment about the selected words. */
  readonly CommentPopover?: Part;
  /** The threads of the words that were pressed. */
  readonly ThreadPopover?: Part;
  /** The signs of comments beside blocks. */
  readonly BlockThreads?: Part;
  /** The editor's own short messages. */
  readonly Notices?: Part;
  readonly CommandPalette?: Part;
  readonly ShortcutsDialog?: Part;
}

const None = (): null => null;

/** The built-in parts with the host's in their places; a part that is `null` draws nothing. */
export function withOwn<T extends { readonly [K in keyof EditorComponents]: unknown }>(
  builtIn: T,
  own: EditorComponents | undefined,
): T {
  if (!own) return builtIn;
  const parts: Record<string, unknown> = { ...builtIn };
  for (const name of Object.keys(builtIn)) {
    const mine = own[name as keyof EditorComponents]; // as-ok: the built-in parts have these names
    if (mine !== undefined) parts[name] = mine ?? None;
  }
  return parts as T; // as-ok: the same names, and the types of a host's parts are checked where they are given
}
