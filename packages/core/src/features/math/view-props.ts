import type { EditorView, ProseNode } from "../../kernel/index.ts";

/** Longest accepted formula (characters); longer input is truncated by the sanitizer. */
export const MAX_LATEX = 20_000;

/** What the view of an equation knows of the document. */
export type MathViewProps = {
  node: ProseNode;
  getPos: () => number | undefined;
  editor: {
    readonly options: { readonly element?: HTMLElement | null };
    readonly isEditable: boolean;
    readonly view: EditorView;
  };
};
