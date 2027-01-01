import { writeOver } from "../../internal/write-over.ts";
import {
  BlockRangeSelection,
  gapCursor,
  KernelExtensionBuilder,
  NodeSelection,
  type ProseCommand,
  runCommand,
  type TiptapEditor,
} from "../../kernel/index.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";
import { setTextAlign } from "./align.ts";
import { type ClearFormattingOptions, clearFormatting } from "./clear-formatting.ts";
import { createEdgeKeys, type EdgeKeys, selectAllKey } from "./edge-keys.ts";
import { enterCommand } from "./enter.ts";
import { expandSelectionPlugin } from "./expand-state.ts";
import { BEHAVIOR_DEFAULTS, type BehaviorOptions } from "./helpers.ts";
import { historyInputPlugin } from "./history-input.ts";
import { satrainInputRules } from "./input-rules.ts";
import { insertBlock, leaveItems } from "./insert-block.ts";
import { blockSelectionPlugin, duplicateBlocks, moveBlock, selectBlockUp } from "./select.ts";
import { blockTab, indentBlock, tabLeaves } from "./tab.ts";
import { triggerPlugin } from "./triggers.ts";

export type { BehaviorOptions } from "./helpers.ts";

/** Run a ProseMirror command against the live editor view. */
const run =
  (editor: TiptapEditor, command: ProseCommand): (() => boolean) =>
  () =>
    editor.view
      ? command(editor.state, editor.view.dispatch.bind(editor.view), editor.view)
      : false;

/** Run a registered list command through the engine (list nodes come from the engine's list extension). */
const listRunner =
  (editor: TiptapEditor) =>
  (command: "sinkListItem" | "liftListItem", itemType: string): boolean =>
    runCommand(editor, command, itemType);

/** Backspace right after an input rule reverts it to the typed text (EC-INP-01). */
const undoRule =
  (editor: TiptapEditor): ProseCommand =>
  () =>
    runCommand(editor, "undoInputRule");

/** Inserting content over a block selection would replace the blocks: such keys are consumed instead. */
const swallowOnBlockSelection: ProseCommand = (state) =>
  state.selection instanceof BlockRangeSelection || state.selection instanceof NodeSelection;

/** First command that handles the key wins. */
const first =
  (...commands: readonly ProseCommand[]): ProseCommand =>
  (state, dispatch, view) =>
    commands.some((c) => c(state, dispatch, view));

/** `Tab` and `Shift-Tab`: one selected block leaves them to the browser; code, lists and text each have a rule. */
const tabKey =
  (opts: BehaviorOptions, keys: EdgeKeys) =>
  (editor: TiptapEditor, outdent: boolean): ProseCommand => {
    const act = first(
      keys.codeTab(opts, outdent),
      keys.listTab(listRunner(editor), outdent),
      blockTab(opts, outdent),
    );
    return (state, dispatch, view) => !tabLeaves(state) && act(state, dispatch, view);
  };

/** `/` plus `@` (mentions, dates), `:` (emoji) and `[` (the `[[` note picker) when those features are on. */
function triggersFor(base: readonly string[], enabled: ReadonlySet<string>): readonly string[] {
  const extra = [
    ...(enabled.has("mention") || enabled.has("date") ? ["@"] : []),
    ...(enabled.has("emoji") ? [":"] : []),
    ...(enabled.has("noteLink") ? ["["] : []),
  ];
  return [...new Set([...base, ...extra])];
}

/**
 * Context-aware Enter / Backspace / Delete / Tab / Esc / select-all and block selection.
 * It runs before the engine's default keymap, so every rule here is a deliberate deviation from native behavior.
 */
export const behaviors: FeatureDefinition<"behaviors", BehaviorOptions> =
  /* @__PURE__ */ defineFeature({
    id: "behaviors",
    group: "behavior",
    requires: ["paragraph"],
    options: BEHAVIOR_DEFAULTS,
    keymap: {
      enter: {
        keys: ["Enter"],
        description: "New block",
        command: "enter",
        stage: 4,
        contexts: ["paragraph", "heading", "callout", "blockquote"],
      },
      enterModal: {
        keys: ["Enter"],
        description: "New line or item",
        command: "enter",
        stage: 3,
        contexts: ["codeBlock", "toggleSummary", "toggleContent", "listItem", "taskItem"],
      },
      exitBelow: {
        keys: ["Mod-Enter"],
        description: "New block below, toggle or check",
        command: "exitBelow",
        stage: 4,
      },
      backspace: {
        keys: ["Backspace", "Mod-Shift-Backspace"],
        description: "Delete back",
        command: "backspace",
        stage: 4,
      },
      deleteForward: {
        keys: ["Delete"],
        description: "Delete forward",
        command: "deleteForward",
        stage: 4,
      },
      listTab: {
        keys: ["Tab", "Shift-Tab"],
        description: "Indent or outdent an item",
        command: "listTab",
        stage: 3,
        contexts: ["listItem", "taskItem"],
      },
      indent: {
        keys: ["Tab"],
        description: "Indent",
        command: "indentBlock",
        stage: 4,
        contexts: ["paragraph", "heading", "codeBlock"],
      },
      outdent: {
        keys: ["Shift-Tab"],
        description: "Outdent",
        command: "outdentBlock",
        stage: 4,
        contexts: ["paragraph", "heading", "codeBlock"],
      },
      selectBlock: {
        keys: ["Escape"],
        description: "Select block",
        command: "selectBlock",
        stage: 5,
      },
      selectAll: {
        keys: ["Mod-a"],
        description: "Select all",
        command: "selectAll",
        stage: 6,
      },
      expandSelection: {
        keys: ["Mod-Alt-Shift-ArrowRight"],
        description: "Expand selection",
        command: "expandSelection",
        stage: 6,
      },
      clearFormatting: {
        keys: ["Mod-\\"],
        description: "Clear formatting",
        command: "clearFormatting",
      },
      contractSelection: {
        keys: ["Mod-Alt-Shift-ArrowLeft"],
        description: "Contract selection",
        command: "contractSelection",
        stage: 6,
      },
      blockUp: {
        keys: ["ArrowUp", "Shift-ArrowUp"],
        description: "Select block above",
        command: "blockUp",
        stage: 5,
      },
      blockDown: {
        keys: ["ArrowDown", "Shift-ArrowDown"],
        description: "Select block below",
        command: "blockDown",
        stage: 5,
      },
      moveBlockUp: {
        keys: ["Mod-Shift-ArrowUp"],
        description: "Move block up",
        command: "moveBlockUp",
        stage: 6,
      },
      moveBlockDown: {
        keys: ["Mod-Shift-ArrowDown"],
        description: "Move block down",
        command: "moveBlockDown",
        stage: 6,
      },
      duplicateBlock: {
        keys: ["Mod-d"],
        description: "Duplicate block",
        command: "duplicateBlock",
        stage: 6,
      },
    },
    extensions: (ctx) => {
      const opts = ctx.options;
      const keys = createEdgeKeys(ctx.env.isMac);
      return [
        // Before every other one: what waits for a key's rules must not reach them.
        KernelExtensionBuilder.create({
          name: "satrainHeldKeys",
          priority: 2000,
          addProseMirrorPlugins: () => [...keys.plugins],
        }),
        KernelExtensionBuilder.create({
          name: "satrainBehaviors",
          priority: 900,
          addProseMirrorPlugins() {
            const e = this.editor;
            return [
              gapCursor(),
              blockSelectionPlugin(),
              expandSelectionPlugin(),
              keys.sideways,
              triggerPlugin(triggersFor(opts.triggers, ctx.enabled)),
              historyInputPlugin(() => ({
                undo: () => e.commands["undo"]?.() ?? false,
                redo: () => e.commands["redo"]?.() ?? false,
              })),
            ];
          },
          addInputRules() {
            return satrainInputRules(this.editor, ctx.enabled, {
              typography: opts.typography,
              locale: () => ctx.lang,
            });
          },
          addCommands() {
            return {
              insertText:
                (text: string) =>
                ({ state, dispatch }) => {
                  const cells = state.selection.ranges.length > 1;
                  if (dispatch)
                    dispatch(cells ? writeOver(state, text) : state.tr.insertText(text));
                  return true;
                },
              insertBlock:
                (type: string, attrs?: Readonly<Record<string, unknown>>) =>
                ({ state, dispatch }) =>
                  insertBlock(type, attrs)(state, dispatch),
              leaveItem:
                (command: string) =>
                ({ tr }) =>
                  leaveItems(tr, command),
              clearFormatting:
                (options?: ClearFormattingOptions) =>
                ({ state, dispatch }) =>
                  clearFormatting(options)(state, dispatch),
              selectBlock:
                () =>
                ({ state, dispatch }) =>
                  selectBlockUp(state, dispatch),
              moveBlockUp:
                () =>
                ({ state, dispatch, view }) =>
                  moveBlock(-1)(state, dispatch, view),
              moveBlockDown:
                () =>
                ({ state, dispatch, view }) =>
                  moveBlock(1)(state, dispatch, view),
              duplicateBlock:
                () =>
                ({ state, dispatch }) =>
                  duplicateBlocks(state, dispatch),
              setTextAlign:
                (args: { readonly align: string | null }) =>
                ({ state, dispatch }) =>
                  setTextAlign(args.align)(state, dispatch),
              indentBlock:
                () =>
                ({ state, dispatch }) =>
                  indentBlock(1)(state, dispatch),
              outdentBlock:
                () =>
                ({ state, dispatch }) =>
                  indentBlock(-1)(state, dispatch),
            };
          },
          addKeyboardShortcuts() {
            const e = this.editor;
            // The features give theirs while the editor is built, in any order: asked for when the key is pressed.
            const own =
              (key: "toggleEnter" | "toggleModEnter" | "taskModEnter"): ProseCommand =>
              (state, dispatch, view) =>
                ctx.services.get(key)?.(state, dispatch, view) ?? false;
            return {
              Enter: run(
                e,
                first(
                  keys.blockEnter,
                  enterCommand(opts, own("toggleEnter"), keys.rareEnter(opts)),
                ),
              ),
              "Shift-Enter": run(e, swallowOnBlockSelection),
              "Mod-Enter": run(e, keys.modEnter(first(own("toggleModEnter"), own("taskModEnter")))),
              Backspace: run(e, first(undoRule(e), keys.backspace)),
              "Mod-Shift-Backspace": run(e, keys.backspace),
              "Mod-Backspace": run(e, keys.backspace),
              "Alt-Backspace": run(e, keys.backspace),
              Delete: run(e, keys.delete),
              "Mod-Delete": run(e, keys.delete),
              "Alt-Delete": run(e, keys.delete),
              Tab: run(e, tabKey(opts, keys)(e, false)),
              "Shift-Tab": run(e, tabKey(opts, keys)(e, true)),
              Escape: run(e, selectBlockUp),
              "Mod-a": run(e, selectAllKey),
              "Mod-Alt-Shift-ArrowRight": run(e, keys.expand),
              "Mod-Alt-Shift-ArrowLeft": run(e, keys.contract),
              ArrowUp: run(e, keys.blockArrow(-1)),
              ArrowDown: run(e, keys.blockArrow(1)),
              "Shift-ArrowUp": run(e, keys.shiftArrow("ArrowUp")),
              "Shift-ArrowDown": run(e, keys.shiftArrow("ArrowDown")),
              "Mod-Shift-ArrowUp": run(e, moveBlock(-1)),
              "Mod-Shift-ArrowDown": run(e, moveBlock(1)),
              "Mod-d": run(e, duplicateBlocks),
              "Mod-\\": run(e, clearFormatting()),
            };
          },
        }),
      ];
    },
  });
