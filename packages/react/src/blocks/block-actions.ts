import type { BlockId, SatrainEditor } from "@satrain/core";
import { type TurnTarget, turnBlocks } from "@satrain/core/engine";
import type { Dragged } from "../geometry/drop-target.ts";
import { backgroundOf } from "../ui/color-tokens.ts";
import { writeCaption } from "../ui/write-caption.ts";
import { availableItems, type BlockItem } from "./catalog.ts";
import { chosenBlocks, selectedBlocks } from "./chosen-blocks.ts";
import { runColumn } from "./column-actions.tsx";

// module-state-ok: immutable lookup table, never mutated
const TARGETS: Readonly<Record<string, TurnTarget>> = {
  paragraph: { type: "paragraph" },
  heading1: { type: "heading", attrs: { level: 1 } },
  heading2: { type: "heading", attrs: { level: 2 } },
  heading3: { type: "heading", attrs: { level: 3 } },
  bulletList: { type: "bulletList" },
  orderedList: { type: "orderedList" },
  taskList: { type: "taskList" },
  toggle: { type: "toggle" },
  blockquote: { type: "blockquote" },
  callout: { type: "callout" },
  codeBlock: { type: "codeBlock" },
};

/** One row of "Turn into". */
export interface TurnChoice {
  readonly item: BlockItem;
  /** All chosen blocks are this already. */
  readonly current: boolean;
  /** Choosing it changes something. */
  readonly can: boolean;
}

/** What the chosen blocks can be turned into, and what they are now. */
export function turnChoices(editor: SatrainEditor, chosen: Dragged): readonly TurnChoice[] {
  const { state } = editor.tiptap;
  const $from = state.doc.resolve(chosen.from);
  const nodes = $from.parent.children.slice($from.index(), state.doc.resolve(chosen.to).index());
  return availableItems(editor).flatMap((item) => {
    const target = TARGETS[item.id];
    if (!target) return [];
    const is = (node: (typeof nodes)[number]): boolean =>
      $from.parent.type.name === target.type ||
      (node.type.name === target.type &&
        (target.attrs === undefined || node.attrs["level"] === target.attrs["level"]));
    return [{ item, current: nodes.every(is), can: turnBlocks(state, chosen, target) !== null }];
  });
}

/** Kinds that are one box around several blocks, or that not every block can be. */
// module-state-ok: immutable lookup table, never mutated
const BOXES: ReadonlySet<string> = new Set(["toggle", "blockquote", "callout", "codeBlock"]);

/**
 * What the choice `id` over selected words does where a command for one line does not do: the blocks they run through
 * become one box, or a toggle each. `undefined`: the command does it. `null`: they cannot become that.
 */
export function turnSelected(
  editor: SatrainEditor,
  id: string,
): ReturnType<typeof turnBlocks> | undefined {
  const target = BOXES.has(id) ? TARGETS[id] : undefined;
  const chosen = target && selectedBlocks(editor);
  return chosen ? turnBlocks(editor.tiptap.state, chosen, target) : undefined;
}

/** Apply one menu choice (`kind:value` or a plain action id) to the chosen blocks: one step for all of them. */
export function runChoice(
  editor: SatrainEditor,
  id: string,
  choice: string,
  announce: (message: string) => void,
): void {
  const [kind, value] = choice.split(":") as [string, string | undefined];
  const blockId = id as BlockId;
  const chosen = chosenBlocks(editor, id);
  if (!chosen) return;
  const ids = chosen.ids as readonly BlockId[]; // as-ok: read from the blocks themselves
  const update = (attrs: Readonly<Record<string, unknown>>): void =>
    void editor.blocks.update(ids, { attrs });
  const sort = (direction: "asc" | "desc"): void => {
    if (editor.blocks.sort(blockId, { direction, locale: editor.locale })) {
      announce(editor.t.t("sort.done", { count: editor.blocks.list({ within: blockId }).length }));
    }
  };
  const move = (command: "moveBlockUp" | "moveBlockDown"): void => {
    editor.blocks.select(ids);
    editor.commands[command]();
  };
  const actions: Record<string, () => void> = {
    turn: () => {
      const target = value ? TARGETS[value] : undefined;
      const tr = target && turnBlocks(editor.tiptap.state, chosen, target);
      if (tr) editor.tiptap.view.dispatch(tr);
    },
    text: () => update({ textColor: value === "default" ? null : value }),
    bg: () => update({ backgroundColor: backgroundOf(value ?? "default") }),
    col: () => runColumn(editor, chosen.from, value),
    dir: () => update({ dir: value === "auto" ? null : value }),
    lang: () => update({ lang: value === "auto" ? null : value }),
    caption: () => writeCaption(editor, chosen.from),
    // The copies are what the hand goes on with: they are selected, and in sight.
    duplicate: () => {
      editor.blocks.select(ids);
      editor.commands["duplicateBlock"]?.();
    },
    clearFormatting: () => {
      editor.blocks.select(ids);
      editor.commands.clearFormatting({ blocks: true });
    },
    copyMarkdown: () => copyBlocksAs(editor, ids, "markdown"),
    copyHtml: () => copyBlocksAs(editor, ids, "html"),
    copyLink: () => {
      if (editor.commands.copyBlockLink(id)) announce(editor.t.t("blockMenu.linkCopied"));
    },
    comment: () => editor.comments.request({ blockId }),
    delete: () => void editor.blocks.remove(ids),
    lock: () => update({ locked: true }),
    unlock: () => update({ locked: null }),
    moveUp: () => move("moveBlockUp"),
    moveDown: () => move("moveBlockDown"),
    sortAsc: () => sort("asc"),
    sortDesc: () => sort("desc"),
  };
  actions[kind]?.();
}

/** "Copy as …": select the blocks, then serialize the selection (EC-CPY-03). */
function copyBlocksAs(
  editor: SatrainEditor,
  ids: readonly BlockId[],
  format: "markdown" | "html",
): void {
  editor.blocks.select(ids);
  void editor.clipboard.copyAs(format);
}
