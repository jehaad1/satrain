import type { ProseCommand } from "../../kernel/index.ts";
import type { BehaviorOptions } from "./helpers.ts";

/** Code blocks: `Tab` inserts one indent step (or indents every selected line), `Shift-Tab` outdents lines. */
export function codeTab(opts: BehaviorOptions, outdent: boolean): ProseCommand {
  return (state, dispatch) => {
    const { $from, $to, empty } = state.selection;
    if ($from.parent.type.name !== "codeBlock") return false;
    if (!dispatch) return true;
    const unit = opts.codeIndent;
    if (empty && !outdent) {
      dispatch(state.tr.insertText(unit, $from.pos));
      return true;
    }
    const text = $from.parent.textContent;
    const to = $to.parent === $from.parent ? $to.parentOffset : text.length;
    const tr = state.tr;
    // Every line the selection touches, by its own indent: the caret may stand before, in or after it.
    let at = text.slice(0, $from.parentOffset).lastIndexOf("\n") + 1;
    do {
      const next = text.indexOf("\n", at);
      const line = next < 0 ? text.slice(at) : text.slice(at, next);
      const pos = tr.mapping.map($from.start() + at);
      if (!outdent) tr.insertText(unit, pos);
      else {
        const spaces = /^ */.exec(line)?.[0].length ?? 0;
        const cut = line.startsWith(unit) ? unit.length : Math.min(spaces, unit.length);
        const less = line.startsWith("\t") ? 1 : cut;
        if (less > 0) tr.delete(pos, pos + less);
      }
      at = next < 0 ? text.length + 1 : next + 1;
    } while (at < to);
    if (tr.docChanged) dispatch(tr.scrollIntoView());
    return true;
  };
}
