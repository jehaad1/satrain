import {
  findWrapping,
  InputRule,
  type NodeType,
  type ProseNode,
  type Transaction,
} from "../kernel/index.ts";
import { ITEM_OF, isLine, isList, joinAt, leaveItem } from "./join.ts";

/** The item whose first line starts at `start` (a place in its text): where the item starts, or `null`. */
function itemAt(doc: ProseNode, start: number): number | null {
  const $at = doc.resolve(start);
  return $at.depth > 2 && $at.index(-1) === 0 && isList($at.node(-2)) ? $at.before(-1) : null;
}

/**
 * A Markdown shortcut that makes a line another kind of block (`# `, `> `, `---`). In the first line of a list item the
 * line leaves the list first, as it does from the `/` menu, and it keeps its color, direction and id (EC-INP-28).
 *
 * @internal
 */
export function lineRule(rule: InputRule): InputRule {
  return new InputRule({
    find: rule.find,
    undoable: rule.undoable,
    handler: (props) => {
      const { tr } = props.state;
      let { from, to } = props.range;
      const line = tr.doc.resolve(from).parent;
      if (!isLine(line)) return null; // the words under a picture stay words (EC-MED-59)
      const item = itemAt(tr.doc, from);
      if (item !== null) {
        const at = leaveItem(tr, item);
        if (at === null) return null;
        const by = at + 1 - from;
        from += by;
        to += by;
        // Asking for `tr` anew brings `state.doc` up to date, where the rule looks for its line.
        props.state.tr.scrollIntoView();
      }
      if (rule.handler({ ...props, range: { from, to } }) === null) return null;
      const now = tr.doc.nodeAt(from - 1);
      if (now?.isTextblock && now.type !== line.type)
        for (const [key, value] of Object.entries(line.attrs))
          if (value !== null && now.attrs[key] === null) tr.setNodeAttribute(from - 1, key, value);
      return undefined;
    },
  });
}

/** Whether a line numbered `number` goes on the list above it. Lists without numbers always go on. */
const goesOn = (list: ProseNode | null | undefined, number: number | null): boolean =>
  list != null &&
  (number === null || list.childCount + Number(list.attrs["start"] ?? 1) === number);

/**
 * A Markdown shortcut that makes a line an item: of the list of that kind next to it, or of a list of its own. In an
 * item of another kind only that item changes; in one of the same kind the letters stay as they were typed (EC-INP-28).
 *
 * @internal
 */
export function listRule(find: RegExp, type: NodeType): InputRule {
  return new InputRule({
    find,
    handler: ({ state, range, match }) => {
      const { tr } = state;
      const number = type.name === "orderedList" ? Number(match[1]) : null;
      const item = itemAt(tr.doc, range.from);
      if (item !== null && tr.doc.resolve(item).parent.type === type) return null;
      tr.delete(range.from, range.to);
      const at = item === null ? wrapLine(tr, range.from, type, number) : leaveItem(tr, item, type);
      if (at === null) return null;
      if (type.name === "taskList" && match.at(-1) === "x")
        tr.setNodeAttribute(at - 1, "checked", true);
      const $item = tr.doc.resolve(at - 1);
      if (number !== null && number !== 1 && $item.index() === 0)
        tr.setNodeAttribute($item.before(), "start", number);
      return undefined;
    },
  });
}

/** Put the line with `pos` in its text into a list. Returns where the line starts then; `null`: it cannot be an item. */
function wrapLine(
  tr: Transaction,
  pos: number,
  type: NodeType,
  number: number | null,
): number | null {
  const range = tr.doc.resolve(pos).blockRange();
  const kind = type.schema.nodes[ITEM_OF[type.name] ?? ""];
  const wrapping = range && kind && findWrapping(range, type);
  if (!range || !wrapping) return null;
  tr.wrap(range, wrapping);
  const steps = tr.steps.length;
  const { nodeBefore } = tr.doc.resolve(range.start);
  const below = tr.doc.resolve(range.end + 4).nodeAfter;
  // Below, a list that starts counting anew goes on from here.
  if (number === null || below?.attrs["start"] === 1) joinAt(tr, range.end + 4);
  if (goesOn(nodeBefore, number)) joinAt(tr, range.start);
  return tr.mapping.slice(steps).map(range.start + 2);
}
