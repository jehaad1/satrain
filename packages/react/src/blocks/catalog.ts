import type { SatrainEditor } from "@satrain/core";
import type { ReactNode } from "react";
import type { EditorUI } from "../context/ui.ts";
import { withAllMessages } from "../i18n/all-messages.ts";
import type { IconName } from "../ui/icon.tsx";
import { databaseItems } from "./database-items.ts";
import { ACCEPT, pickFiles } from "./pick-files.ts";

/** One insertable / convertible block (slash menu and "turn into"). */
export interface BlockItem {
  readonly id: string;
  /** Feature that must be enabled. */
  readonly feature: string;
  /** Translation key of the label (`block.*`). */
  readonly label: Parameters<SatrainEditor["t"]["t"]>[0];
  readonly labelParams?: Readonly<Record<string, string | number>>;
  readonly icon: IconName;
  /** A name that is already in the reader's language, instead of `label` (rows a host adds). */
  readonly title?: string;
  /** A drawing instead of `icon` (rows a host adds). */
  readonly glyph?: ReactNode;
  /** Extra search terms (English); the localized label is always searched too. */
  readonly keywords: readonly string[];
  /** Keyboard hint shown in the menu. */
  readonly hint?: string;
  /** The heading it stands under while nothing is typed (default: by what it is, else the page's own things). */
  readonly group?: BlockGroup;
  /** Extra availability check (media items need an uploader). */
  available?(editor: SatrainEditor): boolean;
  /** Convert/insert at the caret (the typed `/query` is already removed). */
  run(editor: SatrainEditor): boolean;
}

/** A slash item that opens the file picker for one media kind (the upload pipeline inserts the placeholders). */
const media = (kind: "image" | "video" | "audio" | "file", icon: IconName): BlockItem => ({
  id: kind,
  feature: kind,
  label: `media.${kind}`,
  icon,
  keywords: [
    kind,
    "upload",
    "attach",
    ...(kind === "file" ? ["document", "pdf"] : [kind === "image" ? "picture" : "media"]),
  ],
  available: (e) => e.uploads.enabled,
  run: (e) => {
    pickFiles(ACCEPT[kind], true, (files) => void e.uploads.insertFiles(files));
    return true;
  },
});

const heading = (level: 1 | 2 | 3): BlockItem => ({
  id: `heading${level}`,
  feature: "heading",
  label: "block.heading",
  labelParams: { level },
  // One glyph per level: three identical "H" rows read as one choice offered three times.
  icon: level === 1 ? "heading" : level === 2 ? "heading-2" : "heading-3",
  keywords: ["heading", "title", "h", `h${level}`, "header"],
  hint: "#".repeat(level),
  run: (e) => e.commands.setHeading({ level }),
});

/** Text side by side; more columns, up to five, are added from the block menu or between two of them. */
const columns = (count: 2 | 3 | 4): BlockItem => ({
  id: count === 2 ? "columns" : `columns${count}`,
  feature: "columns",
  label: "block.columnsOf",
  labelParams: { count },
  icon: count === 2 ? "columns" : count === 3 ? "columns-3" : "columns-4",
  keywords: ["columns", "layout", "side by side", "grid", `${count}`, `col${count}`],
  run: (e) => e.commands.insertColumns({ count }),
});

/** Whether the line at the caret is an item of this kind of list: choosing that kind for it changes nothing. */
const isItemOf = (editor: SatrainEditor, list: string): boolean => {
  const { $from, $to } = editor.tiptap.state.selection;
  return $from.sameParent($to) && $from.depth > 2 && $from.index(-1) === 0
    ? $from.node(-2).type.name === list
    : false;
};

/** The kinds of blocks the slash menu shows under a heading of their own while nothing is typed. */
export type BlockGroup = "ai" | "text" | "lists" | "media" | "page" | "data";

// module-state-ok: immutable lookup tables, never mutated
const GROUPS: readonly BlockGroup[] = ["ai", "text", "lists", "media", "page", "data"];
const GROUP_OF: Readonly<Record<string, BlockGroup>> = {
  paragraph: "text",
  heading1: "text",
  heading2: "text",
  heading3: "text",
  blockquote: "text",
  callout: "text",
  codeBlock: "text",
  bulletList: "lists",
  orderedList: "lists",
  taskList: "lists",
  toggle: "lists",
  image: "media",
  video: "media",
  audio: "media",
  file: "media",
  embed: "media",
  bookmark: "media",
  table: "page",
  columns: "page",
  columns3: "page",
  columns4: "page",
  divider: "page",
  toc: "page",
  mathBlock: "page",
};
/** The built-in items in the order of the table above (the daily ones first), then the others as they come. */
const ORDER = Object.keys(GROUP_OF);
const place = (item: BlockItem): number => {
  const at = ORDER.indexOf(item.id);
  return at < 0 ? ORDER.length : at;
};

/** The group of an item: its own (`item.group`), or the built-in one (everything else belongs to the page). */
const groupOf = (item: BlockItem): BlockGroup =>
  item.group ?? GROUP_OF[item.id] ?? (item.feature === "database" ? "data" : "page");

/**
 * The items under their groups, daily ones first; empty groups are left out. `order` names the groups to put first.
 *
 * @since 0.1.0
 */
export function groupItems(
  items: readonly BlockItem[],
  order: readonly BlockGroup[] = [],
): readonly { readonly group: BlockGroup; readonly items: readonly BlockItem[] }[] {
  const sorted = [...items].sort((a, b) => place(a) - place(b));
  return [...new Set([...order, ...GROUPS])]
    .map((group) => ({
      group,
      items: sorted.filter((i) => groupOf(i) === group),
    }))
    .filter((g) => g.items.length > 0);
}

/** All block items, in menu order. */
export const BLOCK_ITEMS: readonly BlockItem[] = [
  {
    id: "paragraph",
    feature: "paragraph",
    label: "block.paragraph",
    icon: "paragraph",
    keywords: ["text", "paragraph", "plain", "p"],
    run: (e) => e.commands.setParagraph(),
  },
  heading(1),
  heading(2),
  heading(3),
  {
    id: "bulletList",
    feature: "bulletList",
    label: "block.bulletList",
    icon: "list-bullet",
    keywords: ["bullet", "list", "ul", "unordered"],
    hint: "-",
    run: (e) => isItemOf(e, "bulletList") || e.commands.toggleBulletList(),
  },
  {
    id: "orderedList",
    feature: "orderedList",
    label: "block.orderedList",
    icon: "list-ordered",
    keywords: ["numbered", "ordered", "list", "ol", "1."],
    hint: "1.",
    run: (e) => isItemOf(e, "orderedList") || e.commands.toggleOrderedList(),
  },
  {
    id: "taskList",
    feature: "taskList",
    label: "block.taskList",
    icon: "list-check",
    keywords: ["todo", "to-do", "task", "check", "checklist", "[]"],
    hint: "[]",
    run: (e) => isItemOf(e, "taskList") || e.commands.toggleTaskList(),
  },
  {
    id: "toggle",
    feature: "toggle",
    label: "block.toggle",
    icon: "toggle",
    keywords: ["toggle", "collapse", "expand", "details", "accordion"],
    run: (e) => e.commands.insertToggle(),
  },
  {
    id: "blockquote",
    feature: "blockquote",
    label: "block.blockquote",
    icon: "quote",
    keywords: ["quote", "blockquote", "citation"],
    hint: ">",
    run: (e) => e.commands.toggleBlockquote(),
  },
  {
    id: "callout",
    feature: "callout",
    label: "block.callout",
    icon: "callout",
    keywords: ["callout", "note", "info", "warning", "tip", "alert", "admonition"],
    run: (e) => e.commands.insertBlock("callout"),
  },
  {
    id: "codeBlock",
    feature: "codeBlock",
    label: "block.codeBlock",
    icon: "code-block",
    keywords: ["code", "snippet", "pre", "```"],
    hint: "```",
    run: (e) => e.commands.toggleCodeBlock(),
  },
  {
    id: "divider",
    feature: "divider",
    label: "block.divider",
    icon: "divider",
    keywords: ["divider", "separator", "rule", "hr", "line", "---"],
    hint: "---",
    run: (e) => e.commands.insertBlock("divider"),
  },
  columns(2),
  columns(3),
  columns(4),
  {
    id: "mathBlock",
    feature: "math",
    label: "block.mathBlock",
    icon: "math",
    keywords: ["math", "equation", "latex", "formula", "katex"],
    hint: "$$",
    run: (e) => e.commands.insertBlock("mathBlock"),
  },
  {
    id: "toc",
    feature: "toc",
    label: "block.toc",
    icon: "toc",
    keywords: ["toc", "contents", "outline", "table of contents"],
    run: (e) => e.commands.insertBlock("toc"),
  },
  {
    id: "table",
    feature: "table",
    label: "block.table",
    icon: "table",
    keywords: ["table", "grid", "spreadsheet", "rows"],
    run: (e) => e.commands.insertTable(),
  },
  {
    id: "embed",
    feature: "embed",
    label: "block.embed",
    icon: "globe",
    keywords: ["embed", "youtube", "vimeo", "figma", "spotify", "loom", "iframe"],
    run: (e) => {
      e.embeds.prompt("embed");
      return true;
    },
  },
  {
    id: "bookmark",
    feature: "bookmark",
    label: "block.bookmark",
    icon: "link",
    keywords: ["bookmark", "link", "card", "preview", "url"],
    run: (e) => {
      e.embeds.prompt("bookmark");
      return true;
    },
  },
  {
    id: "noteLink",
    feature: "noteLink",
    label: "block.noteLink",
    icon: "link",
    keywords: ["link", "note", "page", "wiki", "backlink", "reference"],
    hint: "[[",
    run: (e) => e.commands.startNoteLink(),
  },
  media("image", "image"),
  media("video", "video"),
  media("audio", "audio"),
  media("file", "file"),
  {
    id: "island",
    feature: "island",
    label: "block.island",
    icon: "copy",
    keywords: ["embed", "nested", "island", "note", "editor", "card"],
    run: (e) => e.commands.insertBlock("island"),
  },
  ...databaseItems(),
  {
    id: "pageBreak",
    feature: "pageBreak",
    label: "block.pageBreak",
    icon: "page-break",
    keywords: ["page", "break", "print", "pagebreak"],
    run: (e) => e.commands.insertBlock("pageBreak"),
  },
];

/**
 * Blocks that are pages of their own (a table, a database, columns, a toggle, an embed...): offered in the body, never inside a
 * table cell, where inserting one split the table around it. Text, headings, lists, quotes, callouts, code, equations, media and dividers
 * stay available in cells.
 */
// module-state-ok: immutable constant
const NOT_IN_CELLS: ReadonlySet<string> = new Set([
  "toggle",
  "columns",
  "columns3",
  "columns4",
  "toc",
  "table",
  "embed",
  "bookmark",
  "island",
  "pageBreak",
]);

/** Whether the caret is inside a table cell. */
const inCell = (editor: SatrainEditor): boolean => {
  if (!editor.isMounted) return false;
  const { $from } = editor.tiptap.state.selection;
  for (let d = $from.depth; d > 0; d--) {
    const name = $from.node(d).type.name;
    if (name === "tableCell" || name === "tableHeader") return true;
  }
  return false;
};

/** Items available in this editor, where the caret is now. */
export function availableItems(
  editor: SatrainEditor,
  slash: EditorUI["slash"] = {},
): readonly BlockItem[] {
  const cell = inCell(editor);
  const own = (slash.add ?? []).map(
    (item): BlockItem => ({
      keywords: [],
      icon: "plus",
      feature: "paragraph",
      label: "block.paragraph",
      ...item,
    }),
  );
  return [...BLOCK_ITEMS.filter((item) => !slash.remove?.includes(item.id)), ...own].filter(
    (item) =>
      editor.features.has(item.feature) &&
      (item.available?.(editor) ?? true) &&
      !(cell && (item.feature === "database" || NOT_IN_CELLS.has(item.id))),
  );
}

/** The label of an item in the editor's language. */
export const labelOf = (editor: SatrainEditor, item: BlockItem): string =>
  item.title ?? withAllMessages(editor.t).t(item.label, item.labelParams);
