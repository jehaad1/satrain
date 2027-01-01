import { CLOSE_AFTER_META } from "../events/types.ts";
import {
  type CommandProps,
  type KernelExtension,
  KernelExtensionBuilder,
  Plugin,
  startsGroup,
} from "../kernel/index.ts";
import { ownWord } from "./composing.ts";
import { ownLine } from "./own-line.ts";
import type { RepairParts } from "./repairs.ts";
import { sameForAll } from "./same-for-all.ts";
import { undoLetters } from "./undo-letters.ts";

/** An engine plugin (opaque to adapter packages; they build it with their own library, e.g. `y-prosemirror`). */
export type KernelPlugin = Plugin;

/**
 * An extension from engine plugins, commands and keys, without a direct TipTap import. A host uses it for a shortcut of
 * its own. A sync adapter returns it from `SyncAdapter.extensions()` and passes `repairs` (ADR-25).
 */
export function createKernelExtension(spec: {
  readonly name: string;
  readonly priority?: number;
  readonly plugins: () => readonly KernelPlugin[];
  /**
   * Only for a sync adapter: `createRepairs()`. With it come the parts that keep what several people write at once.
   * An editor has one adapter, so two extensions with `repairs` do not go together.
   */
  readonly repairs?: RepairParts;
  /** Editor commands the adapter provides (e.g. `undo`/`redo` when it owns undo). */
  readonly commands?: Readonly<Record<string, () => (props: CommandProps) => boolean>>;
  /** For an adapter that owns undo: what is written from now on is an undo step of its own. */
  readonly closeUndoGroup?: () => void;
  /** Key bindings: key → command name. */
  readonly keys?: Readonly<Record<string, string>>;
}): KernelExtension {
  const { repairs } = spec;
  return KernelExtensionBuilder.create({
    name: spec.name,
    priority: spec.priority ?? 50,
    ...(repairs && {
      addStorage: () => ({ settle: repairs.settle }),
      onCreate: ({ editor }) => repairs.after(editor),
      onTransaction: ({ editor }) => repairs.after(editor),
      onDestroy: repairs.destroy,
    }),
    addOptions: () => ({ keys: spec.keys ?? {} }),
    addProseMirrorPlugins: () => [
      ...(spec.closeUndoGroup ? [groups(spec.closeUndoGroup)] : []),
      ...(repairs ? [undoLetters(), ownLine(), ownWord(), sameForAll(), repairs.plugin] : []),
      ...spec.plugins(),
    ],
    addCommands: () => ({ ...(spec.commands ?? {}) }) as never, // as-ok: command table of the adapter
    addKeyboardShortcuts() {
      const editor = this.editor;
      return Object.fromEntries(
        Object.entries(spec.keys ?? {}).map(([key, command]) => [
          key,
          () =>
            (editor.commands as unknown as Record<string, (() => boolean) | undefined>)[
              command
            ]?.() ?? false, // as-ok: dynamic command lookup
        ]),
      );
    },
  });
}

/** Tells the adapter's undo when a command begins or has ended, before the next change is written into the document. */
function groups(close: () => void): Plugin {
  let ended = false;
  return new Plugin({
    state: {
      init: () => null,
      apply(tr) {
        if (startsGroup(tr) || (ended && tr.docChanged)) close();
        // What a plugin adds (new ids) belongs to the change before it.
        if (tr.docChanged && !tr.getMeta("appendedTransaction"))
          ended = tr.getMeta(CLOSE_AFTER_META) === true;
        return null;
      },
    },
  });
}
