import { BLOCK_WORDS } from "../../i18n/blocks.ts";
import type { JSONObject } from "../../internal/json.ts";
import { KernelNodeBuilder } from "../../kernel/index.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";
import type { BlockAttrs } from "../../schema/attrs.ts";
import { writeTable } from "../table/markdown.ts";
import { type DatabaseContent, databaseContent, databaseTable } from "./content.ts";
import { databaseView } from "./node-view.ts";

export { type DatabaseContent, databaseTable } from "./content.ts";

export {
  createDatabaseRegistry,
  type DatabaseCreated,
  type DatabaseCreateInit,
  type DatabaseHost,
  type DatabaseProvider,
  type DatabaseRefAttrs,
  type DatabaseRegistry,
  type DatabaseViewKind,
} from "./registry.ts";

/** Options of the database feature (none yet). */
export type DatabaseOptions = Record<string, never>;

/** Database node attributes. */
export interface DatabaseAttrs extends Pick<BlockAttrs, "id"> {
  readonly databaseId: string | null;
  readonly viewId: string | null;
  readonly height: number | null;
  readonly showTitle: boolean | null;
  /** The database itself when it is kept in the document, `null` when the host has it. */
  readonly data: DatabaseContent | null;
}

const REF = /^[A-Za-z0-9_.:-]{1,128}$/;
const ref = (v: unknown): string | null => (typeof v === "string" && REF.test(v) ? v : null);

/** A database written into HTML as text; anything unreadable is no database. */
function readData(text: string | null): DatabaseContent | null {
  if (!text) return null;
  try {
    return databaseContent(JSON.parse(text));
  } catch {
    return null;
  }
}

type Cells = {
  readonly content: readonly { readonly type: string; readonly content: readonly Cell[] }[];
};
type Cell = {
  readonly type: string;
  readonly content: readonly { readonly content?: readonly { readonly text: string }[] }[];
};
/** Table JSON as a DOM spec. */
const htmlTable = (table: JSONObject): unknown => [
  "table",
  [
    "tbody",
    ...(table as unknown as Cells).content.map((row) => [
      // as-ok: made by `databaseTable`
      "tr",
      ...row.content.map((cell) => [
        cell.type === "tableHeader" ? "th" : "td",
        cell.content[0]?.content?.[0]?.text ?? "",
      ]),
    ]),
  ],
];

/**
 * A database embedded in the page: a block that references a database (`databaseId`) and remembers the active view. The
 * rows live with the host, behind an adapter; without one `<DatabaseBlocks>` keeps them in the block (`data`). Views need
 * `<DatabaseBlocks>` from `@satrain/database`; without it the block shows a placeholder.
 */
export const database: FeatureDefinition<"database", DatabaseOptions> =
  /* @__PURE__ */ defineFeature({
    id: "database",
    words: BLOCK_WORDS,
    group: "structure",
    nodes: ["database"],
    blockAttrs: { types: ["database"], keys: ["id"] },
    agent: {
      description:
        "A database (table, board, calendar, …) shown from the host's data. Reference only: use query_database to read rows.",
      attrs: {
        databaseId: "id of the host database",
        viewId: "active view id or null",
        height: "fixed height in px or null",
        showTitle: "show the database title",
      },
    },
    fidelity: [{ format: "markdown", drops: ["viewId", "height", "showTitle", "data"] }],
    sanitize: {
      nodes: {
        database: (a) => {
          const h = typeof a["height"] === "number" ? Math.round(a["height"]) : null;
          return {
            ...a,
            databaseId: ref(a["databaseId"]),
            viewId: ref(a["viewId"]),
            height: h !== null && h >= 120 && h <= 4000 ? h : null,
            showTitle: typeof a["showTitle"] === "boolean" ? a["showTitle"] : null,
            data: databaseContent(a["data"]),
          };
        },
      },
    },
    extensions: (ctx) => [
      KernelNodeBuilder.create({
        name: "database",
        group: "block",
        atom: true,
        selectable: true,
        // Never natively draggable: a native drag would cancel the pointer streams of the cards / rows inside (the block
        // handle moves the block with its own pointer engine).
        draggable: false,
        isolating: true,
        addAttributes() {
          const data = (name: string, attr: string) => ({
            default: null,
            parseHTML: (el: HTMLElement) => el.getAttribute(attr),
            renderHTML: (a: Record<string, unknown>) =>
              a[name] !== null && a[name] !== undefined ? { [attr]: String(a[name]) } : {},
          });
          return {
            databaseId: data("databaseId", "data-database-id"),
            viewId: data("viewId", "data-view-id"),
            height: {
              default: null,
              parseHTML: (el: HTMLElement) => {
                const n = Number(el.getAttribute("data-height"));
                return Number.isFinite(n) && n > 0 ? n : null;
              },
              renderHTML: (a: Record<string, unknown>) =>
                typeof a["height"] === "number" ? { "data-height": String(a["height"]) } : {},
            },
            showTitle: {
              default: null,
              parseHTML: (el: HTMLElement) => {
                const v = el.getAttribute("data-show-title");
                return v === null ? null : v === "true";
              },
              renderHTML: (a: Record<string, unknown>) =>
                typeof a["showTitle"] === "boolean"
                  ? { "data-show-title": String(a["showTitle"]) }
                  : {},
            },
            data: {
              default: null,
              parseHTML: (el: HTMLElement) => readData(el.getAttribute("data-database")),
              renderHTML: (a: Record<string, unknown>) =>
                a["data"] ? { "data-database": JSON.stringify(a["data"]) } : {},
            },
          };
        },
        addNodeView() {
          return ((props: Parameters<typeof databaseView>[0]) =>
            databaseView(props, ctx.databases, () => ctx.t.t("database.label"))) as never;
        },
        parseHTML: () => [{ tag: "section.satrain-database" }],
        renderHTML: ({ node, HTMLAttributes }) => {
          const table = databaseTable(node.attrs["data"]);
          return [
            "section",
            {
              ...HTMLAttributes,
              class: "satrain-database",
              role: "group",
              "aria-label": ctx.t.t("database.label"),
            },
            // A page that opens this HTML without the package still shows the rows.
            ...(table ? [htmlTable(table)] : []),
          ] as never; // as-ok: DOM spec
        },
        renderMarkdown: (node, helpers) => {
          const table = databaseTable(
            (node.attrs as Record<string, unknown> | undefined)?.["data"],
          ); // as-ok: JSON attributes
          if (table) return writeTable(table as never, helpers as never); // as-ok: narrower JSON and helper types
          const id = (node.attrs as Record<string, unknown> | undefined)?.["databaseId"];
          return typeof id === "string"
            ? `[Database](satrain:database/${encodeURIComponent(id)})`
            : "";
        },
      }),
    ],
  });
