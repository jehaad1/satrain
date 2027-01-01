import type { JSONObject } from "@satrain/core";
import { databaseTable, toNumber } from "@satrain/core";
import { type DocNode, letterDir, node, num, plainText, str, toNode } from "./node.ts";

/** Nodes that stand in a line of text. */
// module-state-ok: immutable lookup, never mutated
const INLINE: ReadonlySet<string> = new Set([
  "text",
  "hardBreak",
  "mention",
  "date",
  "emoji",
  "mathInline",
]);

/** What says that a line of a list is an item of it. */
function sign(list: DocNode, item: DocNode, index: number): string {
  if (list.type === "taskList") return item.attrs["checked"] === true ? "☑ " : "☐ ";
  if (list.type === "orderedList") return `${num(list.attrs["start"], 1) + index}. `;
  return "• ";
}

/** Blocks as lines of plain text: what a cell of a sheet can hold of them. */
function lines(block: DocNode): string[] {
  if (/List$/.test(block.type))
    return block.content.flatMap((item, i) => {
      const [first = "", ...rest] = item.content.flatMap(lines);
      return [sign(block, item, i) + first, ...rest.map((line) => `  ${line}`)];
    });
  if (block.content.length > 0 && !block.content.every((c) => INLINE.has(c.type)))
    return block.content.flatMap(lines);
  const own = plainText(block);
  const { alt, title, name, url, src, latex } = block.attrs;
  const said = [title, name, alt, latex, url].map(str).find((s) => s !== "");
  const address = str(src);
  return [own || said || (address.startsWith("data:") ? "" : address)];
}

/** Text of a table cell, one line for each block and each item of a list. */
export const cellText = (cell: DocNode): string => cell.content.flatMap(lines).join("\n");

/** A cell where it starts in the grid. */
export interface GridCell {
  readonly cell: DocNode;
  readonly colspan: number;
  readonly rowspan: number;
}

const span = (value: unknown, most: number): number =>
  Math.max(1, Math.min(most, Math.trunc(num(value, 1))));

/** The rows of a table with every cell in its own column; `null` where a merged cell reaches over. */
export function gridOf(table: DocNode): (GridCell | null)[][] {
  const rows = table.content.filter((r) => r.type === "tableRow");
  const grid: (GridCell | null | undefined)[][] = rows.map(() => []);
  rows.forEach((row, r) => {
    let c = 0;
    for (const cell of row.content) {
      while (grid[r]?.[c] !== undefined) c++;
      const colspan = span(cell.attrs["colspan"], 1000);
      const rowspan = span(cell.attrs["rowspan"], rows.length - r);
      for (let y = r; y < r + rowspan; y++)
        for (let x = c; x < c + colspan; x++) {
          const line = grid[y];
          if (line) line[x] = x === c && y === r ? { cell, colspan, rowspan } : null;
        }
      c += colspan;
    }
  });
  return grid.map((line) => Array.from(line, (at) => at ?? null));
}

/** A table node, or a database kept in the document, as a table. */
export function tableNode(table: JSONObject): DocNode {
  const own = toNode(table);
  return own.type === "database" ? toNode(databaseTable(own.attrs["data"]) ?? table) : own;
}

/** What is known of a cell that is read from a sheet. */
export interface SheetCell {
  readonly text: string;
  readonly href?: string | undefined;
  readonly colspan?: number;
  readonly rowspan?: number;
}

/** Columns with nothing but numbers under the headings: they line up at their end, as when they are pasted. */
function numbers(rows: readonly (readonly (SheetCell | null)[])[], header: boolean) {
  const found = new Map<number, boolean>();
  for (const row of header ? rows.slice(1) : rows)
    row.forEach((cell, c) => {
      if (cell && cell.text.trim() !== "")
        found.set(c, found.get(c) !== false && toNumber(cell.text) !== null);
    });
  return new Set([...found].flatMap(([c, all]) => (all ? [c] : [])));
}

function paragraphs({ text, href }: SheetCell): JSONObject[] {
  const marks = href ? { marks: [{ type: "link", attrs: { href } }] } : {};
  return text
    .split(/\r\n|\r|\n/)
    .map((line) => node("paragraph", {}, line ? [{ type: "text", text: line, ...marks }] : []));
}

/** Cells of a sheet as a `table` node; `null` is a place under a merged cell. */
export function tableFrom(
  rows: readonly (readonly (SheetCell | null)[])[],
  options: { readonly header: boolean; readonly rtl?: boolean | undefined },
): JSONObject {
  const { header } = options;
  const ends = numbers(rows, header);
  const words = rows.flatMap((row) => row.map((cell) => cell?.text ?? "")).join(" ");
  const rtl =
    options.rtl ??
    letterDir({ type: "", attrs: {}, marks: [], content: [], text: words }) === "rtl";
  const cellOf = (cell: SheetCell, r: number, c: number): JSONObject => {
    const { colspan = 1, rowspan = 1 } = cell;
    return node(
      header && r === 0 ? "tableHeader" : "tableCell",
      {
        ...(colspan > 1 ? { colspan } : {}),
        ...(rowspan > 1 ? { rowspan } : {}),
        // The attribute is a side of the page, so the end of a line is found from the way the table reads.
        ...(ends.has(c) ? { align: rtl ? "left" : "right" } : {}),
      },
      paragraphs(cell),
    );
  };
  return node(
    "table",
    options.rtl ? { dir: "rtl" } : {},
    rows.map((row, r) =>
      node(
        "tableRow",
        {},
        row.flatMap((cell, c) => (cell ? [cellOf(cell, r, c)] : [])),
      ),
    ),
  );
}
