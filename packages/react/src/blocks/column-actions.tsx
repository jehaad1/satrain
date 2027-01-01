import { type BlockId, COLUMN_COUNT, type SatrainEditor } from "@satrain/core";
import { rectOf } from "../geometry/rect.ts";
import { Icon } from "../ui/icon.tsx";
import type { MenuEntry } from "../ui/menu.tsx";

/** How much one step makes a column wider or narrower, in shares of an equal column. */
const STEP = 0.15;
/** No column gets a smaller share than this by steps. */
const LEAST = 0.35;

/** The column a block stands in, and the row of columns it is part of. */
interface Place {
  readonly pos: number;
  readonly index: number;
  readonly count: number;
  /** The shares of the columns around 1. */
  readonly widths: readonly number[];
  /** They stand one under the other, as in a narrow editor. */
  readonly stacked: boolean;
}

/** The innermost column around the block at `pos`; for a row of columns itself its last column. */
export function columnAround(editor: SatrainEditor, pos: number): Place | null {
  const { doc } = editor.tiptap.state;
  const own = doc.nodeAt(pos);
  const $at = doc.resolve(pos);
  let depth = $at.depth;
  while (depth > 0 && $at.node(depth).type.name !== "columns") depth--;
  const row = own?.type.name === "columns" ? own : depth > 0 ? $at.node(depth) : null;
  if (!row) return null;
  const shares = row.children.map((c) => (c.attrs["width"] as number | null) ?? 1);
  const mean = shares.reduce((sum, w) => sum + w, 0) / shares.length || 1;
  const start = row === own ? pos : $at.before(depth);
  const el = editor.isMounted ? editor.tiptap.view.nodeDOM(start) : null;
  const [first, second] = el instanceof Element ? el.children : [];
  return {
    pos: start,
    stacked: first && second ? rectOf(second).top >= rectOf(first).bottom : false,
    index: row === own ? row.childCount - 1 : $at.index(depth),
    count: row.childCount,
    widths: shares.map((w) => w / mean),
  };
}

/** The shares when the column at `index` takes `by` more, the others giving it in proportion; `null`: there is no room. */
export function sharesWith(
  widths: readonly number[],
  index: number,
  by: number,
): readonly number[] | null {
  const now = widths[index] ?? 1;
  const others = widths.length - now;
  const next = widths.map((w, i) => (i === index ? w + by : w - (by * w) / others));
  return next.some((w) => w < LEAST) ? null : next;
}

/** The rows for the column around a block. */
export function columnEntries(editor: SatrainEditor, pos: number): readonly MenuEntry[] {
  const at = columnAround(editor, pos);
  if (!at) return [];
  const t = editor.t;
  const inside = editor.tiptap.state.doc.nodeAt(pos)?.type.name !== "columns";
  const full = at.count >= COLUMN_COUNT.max;
  return [
    {
      id: "m-columns",
      label: t.t("block.columns"),
      icon: <Icon name="columns" />,
      children: [
        ...(inside
          ? [
              {
                id: "col:before",
                label: t.t("columns.before"),
                icon: <Icon name="column-before" />,
                disabled: full,
              },
            ]
          : []),
        {
          id: "col:after",
          label: t.t("columns.after"),
          icon: <Icon name="column-after" />,
          disabled: full,
        },
        // One under the other each has the whole width: there is nothing to share out.
        ...(at.stacked ? [] : [{ kind: "separator" as const, id: "s-col-width" }]),
        ...(inside && !at.stacked
          ? [
              {
                id: "col:wider",
                label: t.t("columns.wider"),
                icon: <Icon name="column-wider" />,
                disabled: !sharesWith(at.widths, at.index, STEP),
              },
              {
                id: "col:narrower",
                label: t.t("columns.narrower"),
                icon: <Icon name="column-narrower" />,
                disabled: !sharesWith(at.widths, at.index, -STEP),
              },
            ]
          : []),
        ...(at.stacked
          ? []
          : [
              {
                id: "col:even",
                label: t.t("columns.even"),
                icon: <Icon name="columns-even" />,
                disabled: at.widths.every((w) => Math.abs(w - 1) < 0.005),
              },
            ]),
        ...(inside
          ? [
              { kind: "separator" as const, id: "s-col-remove" },
              // All of them as one block: what is done next, also a drag by any handle in it, is done to the whole.
              { id: "col:select", label: t.t("columns.select"), icon: <Icon name="columns" /> },
              {
                id: "col:remove",
                label: t.t("columns.remove"),
                icon: <Icon name="column-delete" />,
                danger: true,
              },
              {
                id: "col:removeAll",
                label: t.t("columns.removeAll"),
                icon: <Icon name="trash" />,
                danger: true,
              },
            ]
          : []),
      ],
    },
  ];
}

/** Do what a row of {@link columnEntries} says, for the column around the block at `pos`. */
export function runColumn(editor: SatrainEditor, pos: number, what: string | undefined): void {
  const at = columnAround(editor, pos);
  const row = at && editor.tiptap.state.doc.nodeAt(at.pos);
  if (!at || !row) return;
  if (what === "wider" || what === "narrower") {
    const widths = sharesWith(at.widths, at.index, what === "wider" ? STEP : -STEP);
    if (widths) editor.commands.setLayoutColumnWidths({ pos: at.pos, widths });
    return;
  }
  if (what === "even") {
    editor.commands.setLayoutColumnWidths({ pos: at.pos, widths: at.widths.map(() => null) });
    return;
  }
  const whole = row.attrs["id"] as BlockId | undefined; // as-ok: written by the editor itself
  if (what === "select" || what === "removeAll") {
    if (whole && what === "select") editor.blocks.select([whole]);
    else if (whole) editor.blocks.remove([whole]);
    editor.focus();
    return;
  }
  // The other commands are for the column with the caret.
  let inside = at.pos + 2;
  for (let i = 0; i < at.index; i++) inside += row.child(i).nodeSize;
  editor.selection.set(inside + 1);
  if (what === "remove") editor.commands.removeLayoutColumn();
  else editor.commands.addLayoutColumn({ side: what === "before" ? "start" : "end" });
}
