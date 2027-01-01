import type { ProseCommand } from "../../kernel/index.ts";
import { sanitizeAlign } from "../../schema/attrs.ts";

/** Align every selected block of text (one step to undo); `start` is the reading edge, so it stores nothing. */
export function setTextAlign(align: string | null): ProseCommand {
  return (state, dispatch) => {
    const value = sanitizeAlign(align);
    const next = value === "start" ? null : value;
    const { tr } = state;
    let found = false;
    for (const { $from, $to } of state.selection.ranges)
      state.doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
        if (!node.isTextblock || !("textAlign" in (node.type.spec.attrs ?? {}))) return true;
        found = true;
        if ((node.attrs["textAlign"] ?? null) !== next) tr.setNodeAttribute(pos, "textAlign", next);
        return false;
      });
    if (found && dispatch && tr.docChanged) dispatch(tr);
    return found;
  };
}
