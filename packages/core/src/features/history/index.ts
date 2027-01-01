import { CLOSE_AFTER_META } from "../../events/types.ts";
import { BY_NUMBER, changesNothing, undoOf } from "../../internal/transactions.ts";
import {
  type CommandProps,
  history,
  KernelExtensionBuilder,
  Plugin,
  type ProseNode,
  ReplaceStep,
  redo,
  redoDepth,
  runCommand,
  Slice,
  type Step,
  type StepMap,
  StepResult,
  undo,
  undoDepth,
} from "../../kernel/index.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";

/** History options. */
export interface HistoryOptions {
  /** How many steps can be undone. */
  readonly depth: number;
  /** Milliseconds within which typing is grouped into one undo step. */
  readonly newGroupDelay: number;
}

/** One stack of the library: it can be told that places have shifted. */
interface Steps {
  addMaps(maps: readonly StepMap[]): Steps;
}
/** The library's state. */
interface Stacks {
  readonly done: Steps;
  readonly undone: Steps;
  /** 0: the next change starts a new step. */
  readonly prevTime: number;
  /** Ours: the change was marked {@link CLOSE_AFTER_META}, so the next one of a person starts a new step. */
  readonly ends?: boolean;
}
const changed = (stacks: Stacks, what: Partial<Stacks>): Stacks =>
  Object.assign(Object.create(Object.getPrototypeOf(stacks)), stacks, what);

/** The library's own mark of `closeHistory`. */
const CLOSED = "closeHistory$";

/**
 * The library's history, and three things it does not know:
 * - A change that changed nothing is nothing to undo (EC-UND-26), and what could be redone still can. Its places are not
 *   told either: they are where they were, and a table put in the place of itself would take all of them away.
 * - A change marked {@link CLOSE_AFTER_META} is a step of its own, with what other plugins add to it (the id of a new
 *   line): the step ends when the next change comes, and not before they had their turn.
 * - What another plugin adds to an undo is stored with the steps to redo, but the steps before it are not told that
 *   their places have shifted: the next undo would then delete other letters. (And the same for a redo.)
 */
function exact(plugin: Plugin): Plugin {
  const { spec } = plugin;
  const own = spec.state;
  if (!own) return plugin;
  return new Plugin({
    ...spec,
    state: {
      ...own,
      apply(tr, value: Stacks, before, after) {
        const root = tr.getMeta("appendedTransaction");
        if (changesNothing(tr) && !undoOf(tr)) {
          // (What it was marked to end is over all the same.)
          const ends = !root && (tr.getMeta(CLOSED) || tr.getMeta(CLOSE_AFTER_META) === true);
          return ends ? changed(value, { prevTime: 0 }) : value;
        }
        const next: Stacks = own.apply.call(
          plugin,
          tr,
          value.ends && !root ? changed(value, { ends: false, prevTime: 0 }) : value,
          before,
          after,
        );
        if (tr.docChanged && (root ? value.ends : tr.getMeta(CLOSE_AFTER_META) === true))
          return changed(next, { ends: true });
        const undone = undoOf(root);
        if (!undone || undoOf(tr) || !tr.docChanged) return next;
        const other = undone === "undo" ? "done" : "undone";
        return changed(next, { [other]: next[other].addMaps(tr.mapping.maps) });
      },
    },
  });
}

/**
 * Undo or redo, and nothing on top of it: TipTap takes the frame off a page that was selected whole and is empty now,
 * and done after a redo that change of its own would leave the steps still to redo pointing at the wrong places
 * (EC-UND-12).
 *
 * When the block I wrote in was moved by somebody else, the step has no place any more and the library does nothing. What
 * I wrote may still be there: then it runs once more with a step in it that changes nothing, so that it notes an undo
 * that can be done again, and `sync/undo-letters.ts` adds to it what is left to do (EC-UND-25).
 */
const step =
  (run: typeof undo, kind: "undo" | "redo") =>
  () =>
  ({ state, dispatch }: CommandProps): boolean => {
    const send = dispatch && ((tr: Tr) => dispatch(tr.setMeta("preventClearDocument", true)));
    if (!send) return run(state);
    const { selection, doc: page } = state;
    const go = (from: typeof state, then: (tr: Tr) => void): boolean => {
      try {
        return run(from, (tr) => {
          strict(tr.doc);
          then(tr);
        });
      } finally {
        strict(page);
      }
    };
    return go(sound(state), (tr) => {
      if (!tr.doc.eq(page) || !isLeft(state, kind)) send(tr);
      // (It may have steps that do nothing: then there is one to redo already.)
      else if (tr.docChanged) send(tr.setMeta(BY_NUMBER, true));
      else go(sound(state, selection), (again) => send(again.setMeta(BY_NUMBER, true)));
    });
  };

type Tr = CommandProps["tr"];

/** Is what this step wrote still on the page? */
const isLeft = (state: CommandProps["state"], kind: "undo" | "redo"): boolean =>
  state.plugins.some(({ spec }) => {
    const { isLeftToUndo } = spec as { isLeftToUndo?(...of: [typeof state, string]): boolean }; // as-ok: our own plugin
    return isLeftToUndo?.(state, kind) === true;
  });

/** A step whose end stands before its beginning. */
const isTurned = (step: Step): boolean => {
  const at = step as { from?: number; to?: number; gapFrom?: number; gapTo?: number }; // as-ok: which kinds have them
  return (at.to ?? 0) < (at.from ?? 0) || (at.gapTo ?? 0) < (at.gapFrom ?? 0);
};

const NOWHERE = "It has no place any more";

/**
 * Words that an undo writes right where it has just taken some away: letters of somebody else may be among both. Marked
 * as `sync/words-back.ts` marks what it writes, the other editors know that none of it is new, and a caret behind such a
 * letter stays there.
 */
function writesAgain(last: Step | undefined, step: Step): Step {
  if (!(step instanceof ReplaceStep && last instanceof ReplaceStep)) return step;
  const { from, to, slice } = step;
  const isBoth = last.slice.size === 0 && last.from === from && from === to;
  return isBoth && slice.content.firstChild?.isInline === true
    ? new ReplaceStep(from, to, slice, true)
    : step;
}

/**
 * A step around a block that somebody deleted, where something else was written since, comes out of the library with its
 * end before its beginning. Applied, it wrote what is between them twice and then broke the undo for good. Such a step
 * has no place any more: it is left out, as the library does with others of that kind. So is one that stops with an
 * error (an attribute behind the end of the page): no undo would get past it again.
 */
function sound(
  state: CommandProps["state"],
  /** Begin with a step that changes nothing; this is where the caret was. */
  selection?: CommandProps["state"]["selection"],
): CommandProps["state"] {
  return Object.create(state, {
    ...(selection && { selection: { value: selection } }),
    tr: {
      get: () => {
        const { tr } = state;
        const maybeStep = tr.maybeStep.bind(tr);
        tr.maybeStep = (step) => {
          if (isTurned(step)) return StepResult.fail(NOWHERE);
          strict(tr.doc);
          try {
            return maybeStep(writesAgain(tr.steps.at(-1), step));
          } catch {
            return StepResult.fail(NOWHERE);
          } finally {
            lenient(tr.doc);
          }
        };
        lenient(tr.doc);
        if (selection) tr.step(new ReplaceStep(0, 0, Slice.empty));
        return tr;
      },
    },
  });
}

/** The library now puts the caret where it was. Behind the end of this page that is the end, and no error. */
function lenient(doc: ProseNode): void {
  const { resolve } = doc;
  doc.resolve = (pos) => resolve.call(doc, Math.min(pos, doc.content.size));
}
const strict = (doc: { resolve?: unknown }): void => void delete doc.resolve;

/** Undo/redo (disabled automatically when collaboration owns undo). */
export const historyFeature: FeatureDefinition<"history", HistoryOptions> =
  /* @__PURE__ */ defineFeature({
    id: "history",
    group: "behavior",
    conflicts: ["collabUndo"],
    keymap: {
      undo: { keys: ["Mod-z"], description: "Undo", command: "undo" },
      redo: { keys: ["Mod-y", "Shift-Mod-z"], description: "Redo", command: "redo" },
    },
    options: { depth: 200, newGroupDelay: 500 },
    extensions: (ctx) => [
      KernelExtensionBuilder.create({
        name: "satrainHistory",
        addProseMirrorPlugins() {
          return [
            exact(history({ depth: ctx.options.depth, newGroupDelay: ctx.options.newGroupDelay })),
          ];
        },
        addCommands() {
          return {
            undo: step(undo, "undo"),
            redo: step(redo, "redo"),
          };
        },
        addKeyboardShortcuts() {
          return {
            "Mod-z": () => runCommand(this.editor, "undo"),
            "Mod-y": () => runCommand(this.editor, "redo"),
            "Shift-Mod-z": () => runCommand(this.editor, "redo"),
          };
        },
      }),
    ],
  });

/** Number of undo steps available. */
export { redoDepth, undoDepth };
