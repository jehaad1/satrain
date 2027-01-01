import {
  type CommandProps,
  KernelNodeBuilder,
  mergeAttributes,
  type ProseNode,
} from "../../kernel/index.ts";
import {
  CellSelection,
  deleteTable,
  goToNextCell,
  mergeCells,
  setCellAttr,
  splitCell,
  toggleHeader,
  toggleHeaderCell,
} from "../../kernel/tables.ts";
import { insertBlocks } from "../behaviors/insert-blocks.ts";
import { tableContextMenuPlugin } from "./context-menu.ts";
import { cellAlign, readTable, tableTokenizer, writeTable } from "./markdown.ts";
import { quietTableEditing, tableRepair } from "./repair.ts";
import { SatrainTableView, tableColumns } from "./view.ts";
import { readCellWidth } from "./widths.ts";

type Attrs = Record<string, unknown>;
type State = CommandProps["state"];
type Dispatch = CommandProps["dispatch"];

/** A `prosemirror-tables` command as an editor command. */
const plain =
  (run: (state: State, dispatch?: Dispatch) => boolean) =>
  () =>
  ({ state, dispatch }: CommandProps): boolean =>
    run(state, dispatch);

const insertTable =
  ({ rows = 3, cols = 3, withHeaderRow = true } = {}) =>
  ({ state, dispatch }: CommandProps): boolean => {
    const { table, tableRow, tableCell, tableHeader } = state.schema.nodes;
    const row = (type: typeof tableCell): ProseNode | undefined =>
      tableRow?.create(
        null,
        Array.from({ length: cols }, () => type?.createAndFill()).flatMap((cell) => cell ?? []),
      );
    const node = table?.create(
      null,
      Array.from({ length: rows }, (_, i) =>
        row(withHeaderRow && i === 0 ? tableHeader : tableCell),
      ).flatMap((r) => r ?? []),
    );
    return node ? insertBlocks([node])(state, dispatch) : false;
  };

/** Delete with every cell of a table selected takes the table, not only what is in the cells. */
function deleteWhole(state: State, dispatch?: Dispatch): boolean {
  const { selection } = state;
  const whole =
    selection instanceof CellSelection && selection.isRowSelection() && selection.isColSelection();
  return whole && deleteTable(state, dispatch);
}

/**
 * The table node: rows, its Markdown, and the commands that `prosemirror-tables` brings (the ones about whole lines are
 * our own, `structure.ts`). Written here rather than taken from TipTap's extension, which cannot be loaded without its
 * column resizing, a second set of line commands and two table views nobody would use.
 */
export const TableNode: ReturnType<typeof KernelNodeBuilder.create> =
  /* @__PURE__ */ KernelNodeBuilder.create({
    name: "table",
    content: "tableRow+",
    group: "block",
    isolating: true,
    parseHTML: () => [{ tag: "table" }],
    renderHTML({ node, HTMLAttributes }) {
      const { style, columns } = tableColumns(node as ProseNode); // as-ok: the kernel's own node class
      return [
        "table",
        mergeAttributes(HTMLAttributes, { style }),
        ["colgroup", {}, ...columns.map((css) => ["col", css ? { style: css } : {}])],
        ["tbody", 0],
      ] as never; // as-ok: DOM spec
    },
    parseMarkdown: readTable as never, // as-ok: narrower token and helper types than the library declares
    renderMarkdown: writeTable as never,
    markdownTokenizer: tableTokenizer as never,
    addCommands() {
      return {
        insertTable,
        deleteTable: plain(deleteTable),
        mergeCells: plain(mergeCells),
        splitCell: plain(splitCell),
        mergeOrSplit: plain((s, d) => mergeCells(s, d) || splitCell(s, d)),
        toggleHeaderRow: plain(toggleHeader("row")),
        toggleHeaderColumn: plain(toggleHeader("column")),
        toggleHeaderCell: plain(toggleHeaderCell),
        setCellAttribute: (name: string, value: unknown) => plain(setCellAttr(name, value))(),
        goToNextCell: plain(goToNextCell(1)),
        goToPreviousCell: plain(goToNextCell(-1)),
        setCellSelection:
          (at: { anchorCell: number; headCell?: number }) =>
          ({ tr, dispatch }: CommandProps): boolean => {
            if (dispatch) tr.setSelection(CellSelection.create(tr.doc, at.anchorCell, at.headCell));
            return true;
          },
      } as never; // as-ok: typed for hosts in `editor/command-args.ts`
    },
    addKeyboardShortcuts() {
      const run = (): boolean => deleteWhole(this.editor.state, this.editor.view.dispatch);
      return { Backspace: run, "Mod-Backspace": run, Delete: run, "Mod-Delete": run };
    },
    addProseMirrorPlugins: () => [tableRepair(), quietTableEditing(), tableContextMenuPlugin()],
    addNodeView: () =>
      (({ node, HTMLAttributes }: { node: ProseNode; HTMLAttributes: Attrs }) =>
        new SatrainTableView(node, HTMLAttributes)) as never, // as-ok: TipTap's NodeViewRenderer
    // Runs for every node type: each says its role on the extension (`tableRole`).
    extendNodeSchema: (extension: { name: string }) => ({ tableRole: ROLES[extension.name] }),
  });

// module-state-ok: immutable lookup
const ROLES: Readonly<Record<string, string>> = {
  table: "table",
  tableRow: "row",
  tableCell: "cell",
  tableHeader: "header_cell",
};

/** A row of cells. */
export const TableRowNode: ReturnType<typeof KernelNodeBuilder.create> =
  /* @__PURE__ */ KernelNodeBuilder.create({
    name: "tableRow",
    content: "(tableCell | tableHeader)*",
    parseHTML: () => [{ tag: "tr" }],
    renderHTML: ({ HTMLAttributes }) => ["tr", HTMLAttributes, 0],
  });

/** A cell (`td`) or a header cell (`th`) that holds `content`; `attributes` are added to the ones every cell has. */
export function cellNode(
  name: "tableCell" | "tableHeader",
  content: string,
  attributes: Attrs,
): ReturnType<typeof KernelNodeBuilder.create> {
  const tag = name === "tableCell" ? "td" : "th";
  return KernelNodeBuilder.create({
    name,
    content,
    isolating: true,
    addAttributes: () => ({
      colspan: { default: 1 },
      rowspan: { default: 1 },
      colwidth: { default: null, parseHTML: readCellWidth },
      align: {
        default: null,
        parseHTML: (el: HTMLElement) =>
          cellAlign((el.style.textAlign || el.getAttribute("align") || "").trim().toLowerCase()),
        renderHTML: (a: Attrs) => {
          const align = cellAlign(a["align"]);
          return align ? { style: `text-align: ${align}` } : {};
        },
      },
      ...attributes,
    }),
    parseHTML: () => [
      {
        // Only space between the tags: an empty cell, not a cell with a space in it.
        tag,
        getAttrs: (el: HTMLElement) =>
          el.children.length === 0 && !/[^ \t\r\n\f]/.test(el.textContent ?? "") ? {} : false,
        getContent: (_: unknown, schema: State["schema"]) =>
          schema.nodes[name]?.createAndFill()?.content as never, // as-ok: a cell can always be filled
      },
      { tag },
    ],
    renderHTML({ HTMLAttributes }) {
      const { colspan, rowspan, ...rest } = HTMLAttributes;
      return [
        tag,
        {
          ...rest,
          ...(Number(colspan) > 1 ? { colspan } : {}),
          ...(Number(rowspan) > 1 ? { rowspan } : {}),
        },
        0,
      ];
    },
  });
}
