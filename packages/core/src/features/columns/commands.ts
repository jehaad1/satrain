import type { EditorState, ProseNode, Transaction } from "../../kernel/index.ts";
import { Fragment, Selection } from "../../kernel/index.ts";
import { insertNode } from "../behaviors/insert-block.ts";

/** The fewest and the most columns side by side: with one there is nothing beside, with more than five nothing to read. */
// module-state-ok: immutable schema limits
export const COLUMN_COUNT = { min: 2, max: 5 } as const;

/** What a command gets from the engine. */
interface CommandProps {
  readonly state: EditorState;
  readonly tr: Transaction;
  readonly dispatch: ((tr: Transaction) => void) | undefined;
}
type Command = (props: CommandProps) => boolean;

/** The column that holds the selection, and the block of columns it is in. */
interface Place {
  /** Position of the `columns` block. */
  readonly pos: number;
  readonly node: ProseNode;
  readonly index: number;
}

function placeOf(state: EditorState): Place | null {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 1; d--)
    if ($from.node(d).type.name === "column")
      return { pos: $from.before(d - 1), node: $from.node(d - 1), index: $from.index(d - 1) };
  return null;
}

const childrenOf = (node: ProseNode): ProseNode[] => {
  const out: ProseNode[] = [];
  node.forEach((child) => void out.push(child));
  return out;
};

/** Where the inside of column `index` starts. */
const insideOf = (pos: number, columns: readonly ProseNode[], index: number): number =>
  columns.slice(0, index).reduce((at, c) => at + c.nodeSize, pos + 1) + 1;

/** Insert `count` empty columns at the caret (2 to 5; default 2); the caret goes into the first. */
export const insertColumns =
  (args?: { readonly count?: number }): Command =>
  ({ state, dispatch }) => {
    const { columns, column } = state.schema.nodes;
    if (!columns || !column) return false;
    const wanted = Math.round(args?.count ?? COLUMN_COUNT.min);
    const count = Math.min(COLUMN_COUNT.max, Math.max(COLUMN_COUNT.min, wanted));
    const made = Array.from({ length: count }, () => column.createAndFill()).flatMap((c) =>
      c ? [c] : [],
    );
    return insertNode(columns.create(null, made))(state, dispatch);
  };

/** Add an empty column beside the one with the caret, and go on in it. Refused when there are five. */
export const addLayoutColumn =
  (args?: { readonly side?: "start" | "end" }): Command =>
  ({ state, tr, dispatch }) => {
    const at = placeOf(state);
    const made = state.schema.nodes["column"]?.createAndFill();
    if (!at || !made || at.node.childCount >= COLUMN_COUNT.max) return false;
    if (dispatch) {
      const index = at.index + (args?.side === "start" ? 0 : 1);
      const inside = insideOf(at.pos, childrenOf(at.node), index);
      tr.insert(inside - 1, made).setSelection(Selection.near(tr.doc.resolve(inside), 1));
      dispatch(tr.scrollIntoView());
    }
    return true;
  };

/**
 * Delete the column that holds the caret. A `columns` block can never keep a single column: the last two collapse into
 * plain blocks (EC-CON-13).
 */
export const removeLayoutColumn =
  (): Command =>
  ({ state, tr, dispatch }) => {
    const at = placeOf(state);
    if (!at) return false;
    const rest = childrenOf(at.node).filter((_c, i) => i !== at.index);
    const replacement =
      rest.length >= COLUMN_COUNT.min
        ? Fragment.from(at.node.copy(Fragment.from(rest)))
        : (rest[0]?.content ?? Fragment.from(state.schema.nodes["paragraph"]?.create()));
    if (dispatch) {
      tr.replaceWith(at.pos, at.pos + at.node.nodeSize, replacement);
      dispatch(tr.scrollIntoView());
    }
    return true;
  };

/** Give the columns of one block their widths, as weights around 1; `null` for an equal share. One undo step. */
export const setLayoutColumnWidths =
  (args: { readonly pos: number; readonly widths: readonly (number | null)[] }): Command =>
  ({ state, tr, dispatch }) => {
    const node = state.doc.nodeAt(args.pos);
    if (node?.type.name !== "columns" || node.childCount !== args.widths.length) return false;
    const usable = args.widths.every((w) => w === null || (Number.isFinite(w) && w > 0));
    if (!usable) return false;
    const equal = args.widths.every((w) => w === null || Math.abs(w - 1) < 0.005);
    let changed = false;
    node.forEach((column, offset, i) => {
      const width = args.widths[i] ?? null;
      const next = equal || width === null ? null : Math.round(width * 1000) / 1000;
      if (next === column.attrs["width"]) return;
      changed = true;
      tr.setNodeAttribute(args.pos + 1 + offset, "width", next);
    });
    if (!changed) return false;
    dispatch?.(tr);
    return true;
  };

/** Make the columns around the caret equally wide again. */
export const equalizeLayoutColumns =
  (): Command =>
  (props): boolean => {
    const at = placeOf(props.state);
    if (!at) return false;
    return setLayoutColumnWidths({ pos: at.pos, widths: childrenOf(at.node).map(() => null) })(
      props,
    );
  };
