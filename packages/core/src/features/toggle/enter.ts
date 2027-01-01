import { chainCommands, type ProseCommand } from "../../kernel/index.ts";
import { caretAt, emptyParagraph } from "../behaviors/helpers.ts";
import { isToggleOpen, setToggleOpen, toggleAround } from "./state.ts";

/** `Enter` inside a toggle summary: open and enter the body, splitting the summary at the caret. */
const summaryEnter: ProseCommand = (state, dispatch) => {
  const { $from } = state.selection;
  if ($from.parent.type.name !== "toggleSummary") return false;
  const hit = toggleAround(state.doc, $from.pos);
  if (!hit) return false;
  if (!dispatch) return true;
  const summary = $from.parent;
  const tr = state.tr;
  const offset = $from.parentOffset;
  const body = hit.node.child(1);
  const bodyStart = hit.pos + 1 + hit.node.child(0).nodeSize; // before toggleContent
  const paragraph = state.schema.nodes["paragraph"];
  if (offset === 0 && summary.content.size > 0) {
    const p = emptyParagraph(state);
    if (!p) return false;
    dispatch(tr.insert(hit.pos, p).scrollIntoView());
    return true;
  }
  const trailing = summary.content.cut(offset);
  if (trailing.size > 0) tr.delete($from.pos, $from.start() + summary.content.size);
  setToggleOpen(state, tr, hit.pos, true);
  const contentStart = tr.mapping.map(bodyStart) + 1;
  if (trailing.size > 0 && paragraph) {
    tr.insert(contentStart, paragraph.create(null, trailing));
    caretAt(tr, contentStart + 1);
  } else if (body.childCount === 0 && paragraph) {
    tr.insert(contentStart, paragraph.create());
    caretAt(tr, contentStart + 1);
  } else {
    caretAt(tr, contentStart + 1);
  }
  dispatch(tr.scrollIntoView());
  return true;
};

/** `Enter` on the empty last paragraph of a toggle body leaves below the toggle. */
const bodyExit: ProseCommand = (state, dispatch) => {
  const { $from } = state.selection;
  const bodyDepth = $from.depth - 1;
  if (
    !state.selection.empty ||
    $from.parent.type.name !== "paragraph" ||
    $from.parent.content.size !== 0 ||
    bodyDepth < 1 ||
    $from.node(bodyDepth).type.name !== "toggleContent" ||
    $from.index(bodyDepth) !== $from.node(bodyDepth).childCount - 1
  )
    return false;
  if (!dispatch) return true;
  const p = emptyParagraph(state);
  if (!p) return false;
  const tr = state.tr;
  tr.delete($from.before(), $from.after());
  const below = tr.mapping.map($from.after(bodyDepth - 1));
  caretAt(tr.insert(below, p), below + 1);
  dispatch(tr.scrollIntoView());
  return true;
};

/** `Enter` in a toggle: its title and its body. */
export const toggleEnter: ProseCommand = chainCommands(summaryEnter, bodyExit);

/** `Mod-Enter` in a toggle summary opens/closes it. */
export const toggleModEnter: ProseCommand = (state, dispatch) => {
  const { $from } = state.selection;
  if ($from.parent.type.name !== "toggleSummary") return false;
  const hit = toggleAround(state.doc, $from.pos);
  if (!hit) return false;
  if (dispatch) {
    const tr = state.tr;
    setToggleOpen(state, tr, hit.pos, !isToggleOpen(state, hit.node));
    dispatch(tr);
  }
  return true;
};
