import { later } from "../internal/later.ts";
import { nativeCaretEvents } from "./native-caret.ts";
import { carryIds } from "./node-ids.ts";
import { EditorState, Plugin, type ProseNode, type Schema, type Transaction } from "./pm.ts";
import {
  type AnyExtension,
  commands,
  getSchema,
  type JSONContent,
  KernelExtensionBuilder,
  TiptapEditor,
} from "./tiptap.ts";

/** An engine extension (opaque to everything outside `kernel/`). */
export type KernelExtension = AnyExtension;

/** Options for {@link createKernel}. */
export interface KernelOptions {
  readonly extensions: readonly KernelExtension[];
  /** Initial ProseMirror doc JSON (already validated/normalized by the caller). */
  readonly content: JSONContent | null;
  readonly editable: boolean;
  /** DOM mount point; omit for headless (no DOM required). */
  readonly element?: HTMLElement | null;
  /** Enable markdown-style input rules (needs a DOM; off headless). */
  readonly inputRules?: boolean;
  /** Attributes of the contenteditable element (re-evaluated on every view update). */
  readonly attributes?: (state: EditorState) => Readonly<Record<string, string>>;
  /** The schema of this editor, before anything is drawn with it. */
  readonly onSchema?: (schema: Schema) => void;
}

/** Pixels kept free around the caret when it scrolls into view. */
export interface ScrollMargin {
  readonly top: number;
  readonly bottom: number;
}

/** The thin Satrain-owned view of the engine instance. */
export interface Kernel {
  readonly schema: Schema;
  readonly state: EditorState;
  readonly isDestroyed: boolean;
  /** The raw TipTap editor (documented escape hatch). */
  readonly tiptap: TiptapEditor;
  /** Transaction counters: `attempted` increments for every dispatch, `applied` only when no plugin filtered it. */
  readonly stats: { readonly attempted: number; readonly applied: number };
  /** Returns `false` when a plugin vetoed the transaction (mode guard, limits). */
  dispatch(tr: Transaction): boolean;
  /**
   * Replace the whole document and **reset every plugin state** (undo history, id index, view state) without a
   * transaction: used by `setContent` so old undo steps can never apply to unrelated content.
   */
  replaceDoc(doc: ProseNode): void;
  setEditable(editable: boolean): void;
  /** Margin kept free around the caret when it is scrolled into view (sticky headers, docked toolbar, keyboard). */
  setScrollMargin(margin: ScrollMargin): void;
  /** Attach the view to a DOM element (idempotent). Safe across React StrictMode mount cycles. */
  mount(element: HTMLElement): void;
  /** Detach the view but keep the state (can be mounted again). */
  unmount(): void;
  readonly isMounted: boolean;
  /** `appended` = transactions added by plugins' `appendTransaction` (e.g. id repair), in order. */
  onTransaction(
    cb: (p: { transaction: Transaction; appended: readonly Transaction[] }) => void,
  ): () => void;
  destroy(): void;
}

/** Build a schema from extensions without creating an editor (works headless; used by validators). */
export function buildSchema(extensions: readonly KernelExtension[]): Schema {
  return getSchema([...extensions]);
}

/**
 * A plugin of the engine that compares the whole page with the one before, after every change. It only gets the page
 * before when `matters` says there may be something to find; otherwise it compares the page with itself, which is free.
 */
export const quiet = (
  { spec }: Plugin,
  matters: (trs: readonly Transaction[], before: EditorState, state: EditorState) => boolean,
): Plugin =>
  new Plugin({
    ...spec,
    appendTransaction(trs, before, state) {
      const old = matters(trs, before, state) ? before : state;
      return spec.appendTransaction?.call(this, trs, old, state);
    },
  });

/** A plugin beside the keys of the engine makes a page that was emptied a paragraph again: only if it was selected. */
const quietKeys = (extension: KernelExtension): KernelExtension =>
  extension.type !== "extension" || extension.name !== "keymap"
    ? extension
    : extension.extend({
        addProseMirrorPlugins() {
          return (this.parent?.() ?? []).map((plugin) =>
            quiet(plugin, (_trs, before) => !before.selection.empty),
          );
        },
      });

/**
 * The engine's command for a shortcut by its name moves each step of the change by the steps before it, which know of
 * each other already: words behind the first one were cut. They are only moved by what the chain did before.
 */
const steadyKeys = /* @__PURE__ */ KernelExtensionBuilder.create({
  name: "steadyKeys",
  addCommands: () => ({
    keyboardShortcut: (name) => (props) => {
      const { tr } = props;
      const steady = { mapping: tr.mapping.slice(0), maybeStep: tr.maybeStep.bind(tr) };
      return commands.keyboardShortcut(name)({ ...props, tr: steady as unknown as Transaction }); // as-ok: all it reads
    },
  }),
});

/** Create the engine instance. Pure state in Node; a mounted view when `element` is given. */
export function createKernel(options: KernelOptions): Kernel {
  const editor = new TiptapEditor({
    element: options.element ?? null,
    extensions: [...options.extensions, steadyKeys],
    ...(options.content ? { content: options.content } : {}),
    editable: options.editable,
    injectCSS: false,
    enableInputRules: options.inputRules ?? false,
    enablePasteRules: options.inputRules ?? false,
    enableCoreExtensions: true,
    emitContentError: false,
    onBeforeCreate: ({ editor: created }) => {
      const manager = created.extensionManager;
      manager.extensions = manager.extensions.map(quietKeys);
      carryIds(created);
      options.onSchema?.(created.schema);
    },
    parseOptions: { preserveWhitespace: "full" },
    editorProps: {
      ...(options.attributes ? { attributes: options.attributes } : {}),
      handleDOMEvents: nativeCaretEvents(),
    },
  });
  if (!options.element) {
    // Headless TipTap builds its state without plugins (they are installed when a view is created);
    // install them so ids, history, guards and every feature plugin behave identically without a DOM.
    editor.view.updateState(editor.state.reconfigure({ plugins: editor.extensionManager.plugins }));
  }
  let mountedEl: HTMLElement | null = options.element ?? null;
  // TipTap reports `isDestroyed` for a never-mounted (headless) editor too, so track destruction ourselves.
  let destroyed = false;
  const stats = { attempted: 0, applied: 0 };
  // The caret's scrolling (EC-BHV-21) is its own chunk, fetched once a view exists; the host's margin is read per scroll.
  let margin: ScrollMargin = { top: 5, bottom: 5 };
  const scrollWhenReady = (): void => {
    later(import("./scroll-caret.ts"), (m) => {
      if (!destroyed && mountedEl) m.installCaretScroll(editor.view, () => margin);
    });
  };
  if (mountedEl) scrollWhenReady();
  editor.on("beforeTransaction", () => {
    stats.attempted++;
  });
  editor.on("transaction", () => {
    stats.applied++;
  });
  return {
    stats,
    get schema() {
      return editor.schema;
    },
    get state() {
      return editor.state;
    },
    get isDestroyed() {
      return destroyed;
    },
    tiptap: editor,
    dispatch(tr) {
      const applied = stats.applied;
      editor.view.dispatch(tr);
      return stats.applied > applied;
    },
    replaceDoc(doc) {
      const state = EditorState.create({ doc, plugins: editor.state.plugins });
      editor.view.updateState(state);
    },
    setEditable(editable) {
      editor.setEditable(editable, false);
    },
    setScrollMargin(next) {
      margin = next;
    },
    mount(element) {
      if (destroyed || mountedEl === element) return;
      if (mountedEl) editor.unmount();
      editor.mount(element);
      mountedEl = element;
      scrollWhenReady();
    },
    unmount() {
      if (!mountedEl || destroyed) return;
      editor.unmount();
      mountedEl = null;
    },
    get isMounted() {
      return mountedEl !== null;
    },
    onTransaction(cb) {
      const handler = (p: {
        transaction: Transaction;
        appendedTransactions: Transaction[];
      }): void => cb({ transaction: p.transaction, appended: p.appendedTransactions });
      editor.on("transaction", handler);
      return () => editor.off("transaction", handler);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      mountedEl = null;
      editor.destroy();
    },
  };
}
