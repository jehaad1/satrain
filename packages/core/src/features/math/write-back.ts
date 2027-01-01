import { Selection } from "../../kernel/index.ts";
import { editTex, type TexField } from "./edit.ts";
import { MAX_LATEX, type MathViewProps } from "./view-props.ts";

/** An equation of a document whose formula is opened for writing. */
export interface EquationField extends Omit<TexField, "onDone"> {
  readonly props: MathViewProps;
  /** The field is gone; what was written is not in the document yet. */
  readonly onClose: () => void;
}

/** Open the TeX field of an equation; what is written there goes into the document when it is done. */
export function editEquation(at: EquationField): ReturnType<typeof editTex> {
  const { view } = at.props.editor;
  const find = () => {
    const pos = at.props.getPos();
    const node = pos === undefined ? null : view.state.doc.nodeAt(pos);
    return pos === undefined || !node ? null : { pos, node };
  };
  return editTex({
    ...at,
    onDone(value, focus) {
      at.onClose();
      const old = find();
      if (old && value !== null && String(old.node.attrs["latex"] ?? "") !== value) {
        const next = { ...old.node.attrs, latex: value.slice(0, MAX_LATEX) };
        view.dispatch(view.state.tr.setNodeMarkup(old.pos, undefined, next));
      }
      at.onInput();
      if (!focus) return;
      // Writing goes on right behind the formula, wherever the caret was before (nowhere, after a first tap).
      const now = find();
      if (now) {
        const behind = view.state.doc.resolve(now.pos + now.node.nodeSize);
        view.dispatch(view.state.tr.setSelection(Selection.near(behind)));
      }
      view.focus();
    },
  });
}
