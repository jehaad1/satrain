import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The drawings of the editor's own buttons and menus: Enliven Icons, line style. This writes the files the packages ship,
 * so no package depends on the icon set and nobody downloads four thousand drawings for a hundred.
 *
 *   node packages/tools/src/icons.ts <folder of the enliven-icons package>
 *
 * A host replaces any of them by name with `icons` (docs/guide/icons.md).
 */
type Names = Readonly<Record<string, string>>;

/** What the toolbar, a menu and a composer draw at first. */
const FIRST: Names = {
  bold: "bold",
  italic: "italic",
  underline: "underline",
  strike: "strikethrough",
  code: "code",
  link: "link",
  highlight: "highlighter",
  "clear-format": "clear-formatting",
  subscript: "subscript",
  superscript: "superscript",
  paragraph: "paragraph",
  "list-bullet": "list",
  "list-ordered": "list-ordered",
  "list-check": "list-todo",
  "align-start": "align-left",
  palette: "palette",
  quote: "quote",
  "code-block": "window-code",
  divider: "divider-horizontal",
  undo: "undo",
  redo: "redo",
  "chevron-down": "chevron-down",
  x: "x",
  plus: "plus",
  "text-color": "text-color",
  "font-size": "font-size",
  refresh: "refresh-cw",
  comment: "comment",
  sparkles: "sparkles",
  more: "dots-horizontal",
};

/** Those of menus and panels. */
const MORE: Names = {
  check: "check",
  "chevron-left": "chevron-left",
  "chevron-right": "chevron-right",
  alt: "accessibility-figure",
  globe: "globe",
  history: "clock-refresh",
  sun: "sun",
  moon: "moon",
  unlink: "link-off",
  heading: "heading-one",
  "heading-2": "heading-two",
  "heading-3": "heading-three",
  "external-link": "external-link",
  search: "search",
  "align-center": "align-center",
  grip: "grip-vertical",
  lock: "lock",
  unlock: "lock-open",
  trash: "trash",
  copy: "copy",
  "arrow-up": "arrow-up",
  "arrow-down": "arrow-down",
  callout: "message-alert",
  columns: "columns-two",
  "columns-3": "columns-three",
  math: "sigma",
  toc: "table-of-contents",
  "page-break": "page-break",
  sort: "arrow-up-down",
  "align-end": "align-right",
  table: "table",
  "row-above": "row-insert-above",
  "row-below": "row-insert-below",
  "column-before": "column-insert-left",
  "column-after": "column-insert-right",
  "row-delete": "row-delete",
  "column-wider": "arrows-expand-horizontal",
  "column-narrower": "arrows-collapse-horizontal",
  "columns-even": "distribute-horizontal",
  "column-delete": "column-delete",
  "header-row": "table-header-row",
  merge: "table-merge-cells",
  split: "table-split-cell",
  caption: "alt-text",
  image: "image",
  video: "play-square",
  audio: "music-note",
  file: "file",
  download: "download",
  database: "database",
  board: "kanban",
  calendar: "calendar",
  gallery: "grid-four",
  timeline: "gantt-chart",
  chart: "bar-chart",
  filter: "filter",
  eye: "eye",
  star: "star",
  rows: "rows-three",
  upload: "upload",
  "header-column": "table-columns",
  "sort-asc": "sort-ascending",
  "sort-desc": "sort-descending",
  eraser: "eraser",
  "arrow-left": "arrow-left",
  "arrow-right": "arrow-right",
  "width-full": "fit-width",
  font: "case-sensitive",
  outdent: "indent-decrease",
  indent: "indent-increase",
  "keyboard-hide": "keyboard-hide",
  pencil: "pencil",
  "align-justify": "align-justify",
};

/** The actions of the AI menu. */
const AI: Names = {
  generate: "pencil",
  continue: "text-ai",
  summarize: "ai-summary",
  outline: "list-dash",
  rewrite: "rewrite",
  shorter: "text-size-decrease",
  longer: "paragraph-spacing",
  grammar: "spell-check",
  tone: "sliders-vertical",
  translate: "translate",
  explain: "info-circle",
  agent: "robot",
  suggestions: "pencil-line",
  ask: "ask-ai",
  send: "arrow-up",
};

/** The kinds of fields of a database. */
const FIELDS: Names = {
  text: "type",
  number: "hashtag",
  select: "select-field",
  multiSelect: "tag",
  date: "calendar",
  checkbox: "checkbox-checked",
  url: "link",
  email: "mail",
  phone: "phone",
  person: "user",
  files: "paperclip",
  rating: "star",
  formula: "function",
  relation: "arrow-up-right",
  rollup: "sigma",
  createdAt: "clock",
  updatedAt: "clock-refresh",
  createdBy: "user",
  updatedBy: "user-edit",
  rename: "rename",
};

/** Not in the set: drawn for the editor, on the same grid and with the same line. */
const OWN_AI: Names = {
  stop: "|M9 7H15A2 2 0 0 1 17 9V15A2 2 0 0 1 15 17H9A2 2 0 0 1 7 15V9A2 2 0 0 1 9 7Z",
};
const OWN: Names = {
  toggle: "M4 7.5L7.79 11.29A1 1 0 0 1 7.79 12.71L4 16.5M12.5 6H20.5M12.5 12H20.5M12.5 18H20.5",
  "columns-4":
    "M7 3.5H17A4 4 0 0 1 21 7.5V16.5A4 4 0 0 1 17 20.5H7A4 4 0 0 1 3 16.5V7.5A4 4 0 0 1 7 3.5ZM7.5 3.5V20.5M12 3.5V20.5M16.5 3.5V20.5",
};

/** What stands where media cannot be shown. */
const MEDIA: Names = {
  image: "image",
  video: "play-square",
  audio: "music-note",
  page: "globe",
  cross: "x",
};

/** Drawn by the stylesheet beside words of the text (a host sets the variable to its own). */
const STYLED: Names = {
  file: "file",
  due: "calendar",
  person: "user",
  plus: "plus",
};

const root = fileURLToPath(new URL("../../..", import.meta.url));

/** Everything between the tags of a drawing's file. */
const LAYERS =
  /<path((?: fill="currentColor"| fill-rule="evenodd"| stroke="none")*) d="([^"]+)"\/>/g;

/**
 * A drawing in one line of text: its strokes, and after a bar the parts that are filled (the dots of a list). Anything
 * else would not be drawn right, so it is an error here.
 */
function drawingOf(folder: string, name: string): string {
  const file = join(folder, "svg/line", `${name}.svg`);
  if (!existsSync(file)) throw new Error(`Enliven Icons has no "${name}" in the line style.`);
  const [, inside = ""] = /<svg[^>]*>(.*)<\/svg>/s.exec(readFileSync(file, "utf8")) ?? [];
  if (inside === "" || inside.replaceAll(LAYERS, "") !== "")
    throw new Error(`"${name}" has more than strokes and filled parts: ${inside.slice(0, 200)}`);
  const layers = [...inside.matchAll(LAYERS)].map(([, how = "", d = ""]) => ({ how, d }));
  const pick = (isFilled: boolean): string =>
    layers.flatMap(({ how, d }) => (how.includes("fill") === isFilled ? [d] : [])).join("");
  const filled = pick(true);
  return filled ? `${pick(false)}|${filled}` : pick(false);
}

const listOf = (folder: string, names: Names, own: Names = {}): string =>
  JSON.stringify(
    {
      ...Object.fromEntries(
        Object.entries(names).map(([id, name]) => [id, drawingOf(folder, name)]),
      ),
      ...own,
    },
    null,
    2,
  );

/** A drawing as the value of a CSS variable, for `mask`. */
function maskOf(folder: string, name: string): string {
  const [lines = "", filled = ""] = drawingOf(folder, name).split("|");
  const path = (d: string, how: string): string => (d ? `<path d='${d}'${how}/>` : "");
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.75' stroke-linecap='round' stroke-linejoin='round'>${path(lines, "")}${path(filled, " fill='black' fill-rule='evenodd' stroke='none'")}</svg>`;
  return `url("data:image/svg+xml,${svg.replaceAll("<", "%3C").replaceAll(">", "%3E")}")`;
}

const NOTE =
  "// Written by packages/tools/src/icons.ts from Enliven Icons (line). Change the lists there.\n";

/** Write the files (then `biome check --write` them, as everything written by hand). */
export function writeIcons(folder: string): void {
  const files: Readonly<Record<string, string>> = {
    "packages/react/src/ui/first-icons.ts": `${NOTE}
/** What the toolbar, a menu and a composer draw at first. */
export const FIRST_ICONS = ${listOf(folder, FIRST)} as const;
`,
    "packages/react/src/ui/more-icons.ts": `${NOTE}
/** The drawings of menus and panels: they come with the first of those (\`i18n/more.ts\`), not with the toolbar. */
export const MORE_ICONS = ${listOf(folder, MORE, OWN)} as const;
`,
    "packages/ai/src/ui/action-icons.ts": `${NOTE}
/** The actions of the AI menu. */
export const ACTION_ICONS = ${listOf(folder, AI, OWN_AI)} as const;
`,
    "packages/database/src/ui/field-icons.ts": `${NOTE}
/** The kinds of fields. */
export const FIELD_ICONS = ${listOf(folder, FIELDS)} as const;
`,
    "packages/core/src/features/media/marks.ts": `${NOTE}
/** What stands where media cannot be shown: strokes, and after a bar the parts that are filled. */
export const MEDIA_MARKS = ${listOf(folder, MEDIA)} as const;
`,
    "packages/react/src/ui/cloud-icon.ts": `${NOTE}
/** The cloud behind the state of the sync. */
export const CLOUD = ${JSON.stringify(drawingOf(folder, "cloud"))};
`,
    "packages/database/src/ui/star-icon.ts": `${NOTE}
/** A star of a rating. */
export const STAR = ${JSON.stringify(drawingOf(folder, "star"))};
`,
    "packages/styles/src/icons.css": `/* Written by packages/tools/src/icons.ts from Enliven Icons (line). Change the lists there. */
@layer satrain.content {
  :where(.satrain-root) {
${Object.entries(STYLED)
  .map(([id, name]) => `    --satrain-icon-${id}: ${maskOf(folder, name)};`)
  .join("\n")}
  }
}
`,
  };
  for (const [file, text] of Object.entries(files)) writeFileSync(join(root, file), text);
}

const folder = process.argv[2];
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!folder) throw new Error("Name the folder of the enliven-icons package.");
  writeIcons(folder);
}
