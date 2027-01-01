// A table in GFM Markdown: reading, writing, and the one thing the reader gets wrong (a `|` inside code).

interface Json {
  readonly type?: string;
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly content?: readonly Json[];
}
interface Writer {
  renderChildren(nodes: unknown): string;
}
interface Token {
  readonly tokens?: unknown;
  readonly align?: unknown;
}
interface TableToken {
  readonly align?: readonly unknown[];
  readonly header?: readonly Token[];
  readonly rows?: readonly (readonly Token[])[];
}
interface Reader {
  createNode(type: string, attrs?: Record<string, unknown>, content?: unknown[]): unknown;
  parseInline(tokens: never): unknown;
}

/** One of the three alignments a cell can have, or `null`. */
export const cellAlign = (v: unknown): "left" | "center" | "right" | null =>
  v === "left" || v === "center" || v === "right" ? v : null;

/** Escape every bare `|`; one that is escaped already stays as it is. */
const escapePipes = (text: string): string =>
  text.replace(/\\.|\|/g, (hit) => (hit === "|" ? "\\|" : hit));

/** The lines of a cell: `<br>` is the one way GFM has to say where the next one starts. */
function lines(tokens: unknown): unknown[][] {
  const out: unknown[][] = [[]];
  for (const token of Array.isArray(tokens) ? (tokens as { raw?: string }[]) : [])
    if (/^<br\s*\/?>$/i.test(token.raw ?? "")) out.push([]);
    else out[out.length - 1]?.push(token);
  return out;
}

/** A Markdown token of a table as table JSON. */
export function readTable(token: TableToken, h: Reader): unknown {
  const row = (type: string, cells: readonly Token[]): unknown =>
    h.createNode(
      "tableRow",
      {},
      cells.map((cell, i) => {
        const align = cellAlign(token.align?.[i] ?? cell.align);
        return h.createNode(
          type,
          align ? { align } : {},
          lines(cell.tokens).map((tokens) => ({
            type: "paragraph",
            content: h.parseInline(tokens as never), // as-ok: marked tokens, passed through
          })),
        );
      }),
    );
  return h.createNode("table", undefined, [
    ...(token.header ? [row("tableHeader", token.header)] : []),
    ...(token.rows ?? []).map((cells) => row("tableCell", cells)),
  ]);
}

function cellText(cell: Json, h: Writer): string {
  const parts = cell.content ?? [];
  const raw =
    parts.length > 1 ? parts.map((p) => h.renderChildren(p)).join("\n") : h.renderChildren(parts);
  return escapePipes(raw.replace(/[ \t]*\r?\n[ \t]*/g, "<br>").trim());
}

const RULE = {
  left: (dashes: string) => `:${dashes.slice(1)}`,
  right: (dashes: string) => `${dashes.slice(1)}:`,
  center: (dashes: string) => `:${dashes.slice(2)}:`,
} as const;

interface Written {
  readonly text: string;
  readonly header?: boolean;
  readonly align?: "left" | "center" | "right" | null;
}

/** The cells in their columns: GFM has no merged cells, so the places one reaches over are empty. */
function written(node: Json, h: Writer): Written[][] {
  const rows = node.content ?? [];
  const grid: Written[][] = rows.map(() => []);
  rows.forEach((row, r) => {
    for (const cell of row.content ?? []) {
      const from = [...(grid[r] ?? []), undefined].findIndex((place) => !place);
      const { align, colspan, rowspan } = cell.attrs ?? {};
      for (const line of grid.slice(r, r + (Number(rowspan) || 1)))
        for (let c = from; c < from + (Number(colspan) || 1); c++) line[c] = { text: "" };
      const line = grid[r];
      if (line)
        line[from] = {
          text: cellText(cell, h),
          header: cell.type === "tableHeader",
          align: cellAlign(align),
        };
    }
  });
  return grid;
}

/** Table JSON as GFM: padded columns, and an empty header when the table has none (GFM cannot do without). */
export function writeTable(node: Json, h: Writer): string {
  const rows = written(node, h);
  const columns = Math.max(0, ...rows.map((r) => r.length));
  if (columns === 0) return "";
  const each = <T>(of: (column: number) => T): T[] =>
    Array.from({ length: columns }, (_, i) => of(i));
  const widths = each((i) => Math.max(3, ...rows.map((r) => r[i]?.text.length ?? 0)));
  const line = (cells: readonly string[]): string => `| ${cells.join(" | ")} |\n`;
  const texts = (row: (typeof rows)[number] | null): string =>
    line(each((i) => (row?.[i]?.text ?? "").padEnd(widths[i] ?? 3)));
  const head = rows[0]?.some((c) => c.header) ? (rows[0] ?? null) : null;
  const rule = each((i) => {
    const align = rows.find((r) => r[i]?.align)?.[i]?.align;
    const dashes = "-".repeat(widths[i] ?? 3);
    return align ? RULE[align](dashes) : dashes;
  });
  return `\n${texts(head)}${line(rule)}${(head ? rows.slice(1) : rows).map(texts).join("")}`;
}

/** The two lines a table starts with: one with a `|`, then the rule. */
function startsTable(src: string): boolean {
  const [first = "", rule = ""] = src.split("\n", 2);
  return first.includes("|") && rule.includes("|") && /^[ \t|:]*-[ \t|:-]*$/.test(rule);
}

/** Escape the pipes inside the code spans of a line, so they do not end a cell. Unclosed backticks are left alone. */
const protectCode = (line: string): string =>
  line.includes("|") && line.includes("`")
    ? line.replace(/\\.|(`+)(?!`)(.*?)(?<!`)\1(?!`)|`+/g, (hit, ticks: string | undefined) =>
        ticks ? escapePipes(hit) : hit,
      )
    : line;

interface Lexer {
  blockTokens(src: string): readonly unknown[];
}

/** Runs before the Markdown reader's own table rule, only for tables with a `|` inside code. */
export const tableTokenizer = {
  name: "table",
  level: "block" as const,
  start: (src: string): number => (startsTable(src) ? 0 : -1),
  tokenize(src: string, _before: unknown, helper: Lexer): Record<string, unknown> | undefined {
    if (!startsTable(src)) return undefined;
    const [block = ""] = src.split("\n\n", 1);
    const safe = block.split("\n").map(protectCode).join("\n");
    if (safe === block) return undefined;
    const token = helper.blockTokens(safe)[0] as { type?: string; raw?: string } | undefined; // as-ok: a marked token
    if (token?.type !== "table" || !token.raw) return undefined;
    // The reader moves on by the length of `raw`: it has to be the text as it was written.
    const raw = src.split("\n").slice(0, token.raw.split("\n").length).join("\n");
    return { ...token, raw };
  },
};
