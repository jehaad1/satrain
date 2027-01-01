import { inOrder } from "../../internal/hold.ts";
import type { EditorState, ProseCommand } from "../../kernel/index.ts";
import { LIST_ITEMS, LISTS } from "./helpers.ts";

/**
 * `Tab`/`Shift-Tab` in lists: sink under the previous sibling / lift one level, every selected
 * item at once. Impossible moves (first item, top-level lift) are CONSUMED so focus never jumps out by accident.
 */
export function listTab(
  run: (command: "sinkListItem" | "liftListItem", itemType: string) => boolean,
  outdent: boolean,
): ProseCommand {
  return (state, dispatch, view) => {
    const { $from, $to } = state.selection;
    const range = $from.blockRange($to, (n) => LISTS.has(n.type.name));
    if (!range) return false;
    const itemName = range.parent.child(range.startIndex).type.name;
    const holder = range.depth > 0 ? $from.node(range.depth - 1) : null;
    const above = holder?.maybeChild($from.index(range.depth - 1) - 1);
    if (!outdent) {
      if (range.startIndex > 0) run("sinkListItem", itemName);
      else if (above && LISTS.has(above.type.name)) across("in")(state, dispatch, view);
    } else if (holder?.type.name === itemName) run("liftListItem", itemName);
    else if (holder && LIST_ITEMS.has(holder.type.name)) across("out")(state, dispatch, view);
    return true;
  };
}

/** In the first line of an item whose list stands in an item of another kind (a task under a bullet). */
export const underOther = ({ selection: { $from } }: EditorState): boolean =>
  $from.depth > 3 &&
  $from.index(-1) === 0 &&
  LIST_ITEMS.has($from.node(-1).type.name) &&
  LIST_ITEMS.has($from.node(-3).type.name) &&
  $from.node(-1).type !== $from.node(-3).type;

/**
 * One level in or out between lists of different kinds. It is rare, so its code comes with the first use; the key is
 * taken at once.
 */
export const across =
  (dir: "in" | "out"): ProseCommand =>
  (_state, dispatch, view) => {
    if (dispatch && view)
      inOrder(view, import("../../placement/late.ts"), (m) => {
        if (!view.isDestroyed) m.nestAcross(view.state, view.dispatch.bind(view), dir);
      });
    return true;
  };
