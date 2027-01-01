import { holdOf, holdPlugin } from "../../internal/hold.ts";
import { type LazyChunk, lazyChunk } from "../../internal/lazy-chunk.ts";
import { whenIdle } from "../../internal/when-idle.ts";
import {
  AllSelection,
  BlockRangeSelection,
  type EditorState,
  Plugin,
  type ProseCommand,
  TextSelection,
} from "../../kernel/index.ts";
import type { ArrowKey } from "./arrows.ts";
import { isRareEnter } from "./enter.ts";
import { type BehaviorOptions, depthOf, LIST_ITEMS } from "./helpers.ts";

/**
 * What Backspace and Delete do at the edge of a block (join, unwrap, select a picture, take selected blocks away), the
 * arrows and Enter with blocks selected, Tab in code, and the wider and narrower selection. Writing in a line needs none
 * of them, so they are a chunk of their own, fetched when the browser is idle.
 */
export const edgeKeys: LazyChunk<typeof import("./late-keys.ts")> = /* @__PURE__ */ lazyChunk(
  () => import("./late-keys.ts"),
);

type Rules = typeof import("./late-keys.ts");

const always = (): boolean => true;
const blocksSelected = ({ selection }: EditorState): boolean =>
  selection instanceof BlockRangeSelection;
/** At the edge of a line, or with blocks selected: elsewhere the engine's own handling is right. */
const atEdge =
  (end: boolean) =>
  ({ selection }: EditorState): boolean => {
    if (!(selection instanceof TextSelection)) return true;
    const { parent, parentOffset } = selection.$from;
    return selection.empty && parentOffset === (end ? parent.content.size : 0);
  };
const inCode = ({ selection }: EditorState): boolean =>
  selection.$from.parent.type.name === "codeBlock";

/**
 * `Mod-a` in steps: the line, what is around it, the document. It never waits, a copy may follow at once: until the
 * rules are here the step after the line is the document (EC-BHV-34).
 */
export const selectAllKey: ProseCommand = (state, dispatch, view) => {
  const rules = edgeKeys.peek();
  if (rules) return rules.selectAllStaged(state, dispatch, view);
  const { $head, from, to } = state.selection;
  const [start, end] = [$head.start(), $head.end()];
  const line = $head.parent.isTextblock && from >= start && to - from < end - start;
  dispatch?.(
    state.tr.setSelection(
      line ? TextSelection.create(state.doc, start, end) : new AllSelection(state.doc),
    ),
  );
  return true;
};

/** The commands of one editor whose rules come late. */
export interface EdgeKeys {
  readonly plugins: readonly Plugin[];
  readonly backspace: ProseCommand;
  readonly delete: ProseCommand;
  /** Enter with blocks selected. */
  readonly blockEnter: ProseCommand;
  /** Enter in code, in a caption, out of a quote. */
  readonly rareEnter: (opts: BehaviorOptions) => ProseCommand;
  /** Mod-Enter: what a feature does with it (`own`), else a new line below. */
  readonly modEnter: (own: ProseCommand) => ProseCommand;
  /** Tab and Shift-Tab in a list. */
  readonly listTab: (run: Parameters<Rules["listTab"]>[0], outdent: boolean) => ProseCommand;
  /** Up and down with blocks selected. */
  readonly blockArrow: (dir: -1 | 1) => ProseCommand;
  /** Shift with an arrow, where the browser would stop or select something else; without the rules, the browser's way. */
  readonly shiftArrow: (key: ArrowKey) => ProseCommand;
  /** Shift with an arrow to the side: moving in the text, not a shortcut to change, so not in the keymap. */
  readonly sideways: Plugin;
  /** Tab and Shift-Tab in a code block. */
  readonly codeTab: (opts: BehaviorOptions, outdent: boolean) => ProseCommand;
  readonly expand: ProseCommand;
  readonly contract: ProseCommand;
}

/**
 * The keys of one editor whose rules are in the chunk. Pressed before it is here a key waits, with all that is pressed
 * behind it ({@link holdPlugin}); if the chunk cannot be fetched, the engine's own rules apply.
 */
export function createEdgeKeys(isMac: boolean): EdgeKeys {
  /** A command from the chunk, for the presses `wanted` says yes to. */
  const late =
    (
      key: KeyboardEventInit,
      pick: (rules: Rules) => ProseCommand,
      wanted: (state: EditorState) => boolean,
    ): ProseCommand =>
    (state, dispatch, view) => {
      if (!wanted(state)) return false;
      const rules = edgeKeys.peek();
      if (rules) return pick(rules)(state, dispatch, view);
      const hold = view && holdOf(view);
      if (!hold || hold.gaveUp()) return false;
      hold.key(view, key, edgeKeys.load());
      return true;
    };
  const wider = (key: string): KeyboardEventInit => ({
    key,
    altKey: true,
    shiftKey: true,
    ctrlKey: !isMac,
    metaKey: isMac,
  });
  const fetchRules = (): void => {
    edgeKeys.load().catch(() => undefined); // asked for again by the first key that needs them
  };
  const shiftArrow = (key: ArrowKey): ProseCommand =>
    late(
      { key, shiftKey: true },
      (rules) => rules.shiftArrow(key),
      ({ selection }) => edgeKeys.peek() !== null || !(selection instanceof TextSelection),
    );
  return {
    // Fetched when the page has settled, or as soon as someone comes into the editor.
    plugins: [
      holdPlugin(edgeKeys.load),
      new Plugin({
        appendTransaction: (trs, before, now) =>
          before.selection instanceof TextSelection &&
          !before.selection.empty &&
          trs.some((tr) => tr.docChanged)
            ? edgeKeys.peek()?.dropEmptied(trs, before, now)
            : null,
        view: (view) => ({
          destroy: whenIdle(view.dom.ownerDocument.defaultView, fetchRules),
        }),
        props: { handleDOMEvents: { focus: fetchRules } },
      }),
    ],
    backspace: late({ key: "Backspace" }, (rules) => rules.backspaceCommand, atEdge(false)),
    delete: late({ key: "Delete" }, (rules) => rules.deleteCommand, atEdge(true)),
    blockEnter: late({ key: "Enter" }, (rules) => rules.enterBlockSelection, blocksSelected),
    rareEnter: (opts) => late({ key: "Enter" }, (rules) => rules.rareEnter(opts), isRareEnter),
    modEnter: (own) =>
      late(
        { key: "Enter", ctrlKey: !isMac, metaKey: isMac },
        (rules) => rules.modEnter(own),
        always,
      ),
    listTab: (run, shiftKey) =>
      late(
        { key: "Tab", shiftKey },
        (rules) => rules.listTab(run, shiftKey),
        ({ selection }) => depthOf(selection.$from, (n) => LIST_ITEMS.has(n.type.name)) > 0,
      ),
    blockArrow: (dir) =>
      late(
        { key: dir < 0 ? "ArrowUp" : "ArrowDown" },
        (rules) => rules.moveBlockSelection(dir),
        blocksSelected,
      ),
    shiftArrow,
    sideways: new Plugin({
      props: {
        handleKeyDown: (view, { key, shiftKey, altKey, ctrlKey, metaKey }) =>
          shiftKey &&
          !(altKey || ctrlKey || metaKey) &&
          (key === "ArrowLeft" || key === "ArrowRight") &&
          shiftArrow(key)(view.state, view.dispatch, view),
      },
    }),
    codeTab: (opts, shiftKey) =>
      late({ key: "Tab", shiftKey }, (rules) => rules.codeTab(opts, shiftKey), inCode),
    expand: late(wider("ArrowRight"), (rules) => rules.expandSelection, always),
    contract: late(wider("ArrowLeft"), (rules) => rules.contractSelection, always),
  };
}
