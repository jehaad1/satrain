import { normalizeKey } from "../registry/keymap/normalize.ts";
import type { KeyBinding, RoutedKeymap } from "../registry/keymap/registry.ts";
import type { KernelExtension } from "./engine.ts";
import { type EditorState, keydownHandler, Plugin } from "./pm.ts";
import { KernelExtensionBuilder, type TiptapEditor } from "./tiptap.ts";

type Handler = () => boolean;
type HandlerTable = Readonly<Record<string, (props: { editor: unknown }) => boolean>>;

/** Keys the browser formats or undoes with by itself: a shortcut that was turned off must not come back that way. */
// module-state-ok: immutable pattern
const NATIVE = /^(?:Ctrl|Meta)-(?:Shift-)?[biuzy]$/;

/** Routes changed shortcuts to the handlers the features registered for their first keys. */
export interface ShortcutRouting {
  /** The same extension, with keys that listen to the registry. `source` is the feature it belongs to. */
  wrap(extension: KernelExtension, source: string): KernelExtension;
  /** Bindings of the keys an adapter brings (Yjs has its own undo), so they are listed and can be changed as well. */
  adopt(extension: KernelExtension): KernelExtension;
  /** Calls the handlers under their new keys. Belongs above every other extension. */
  readonly extensions: readonly KernelExtension[];
}

/** Node types around the selection, innermost first. */
function contextOf(state: EditorState): string[] {
  const { $from } = state.selection;
  const out: string[] = [];
  for (let d = $from.depth; d >= 0; d--) out.push($from.node(d).type.name);
  return out;
}

/** How near the binding's context is (0 = the innermost node); `null` = it does not apply here. */
function nearness(binding: KeyBinding, stack: readonly string[]): number | null {
  const contexts = binding.contexts ?? [];
  if (contexts.length === 0) return Number.MAX_SAFE_INTEGER;
  const found = contexts.map((c) => stack.indexOf(c)).filter((i) => i >= 0);
  return found.length > 0 ? Math.min(...found) : null;
}

/**
 * Shortcuts that can be changed and turned off (EC-KEY-01). Features bind their keys as usual; each of their handlers
 * is wrapped so that it rests while the registry gives its binding other keys, and one plugin above all others calls it
 * under the new ones. Until a shortcut is changed nothing but a lookup is added to a key press.
 */
export function createShortcutRouting(registry: RoutedKeymap): ShortcutRouting {
  const norm = (key: string): string => normalizeKey(key, registry.isMac);
  /** Binding id and first key → what the feature does for it. */
  const handlers = new Map<string, Handler>();
  const slot = (id: string, key: string): string => `${id} ${key}`;

  /** May the feature act on its own key here? Of several bindings of one key the nearest context decides. */
  const rests = (ids: readonly string[], key: string, state: EditorState): boolean => {
    if (!ids.some((id) => registry.isChanged(id))) return false;
    const stack = contextOf(state);
    const here = ids
      .map((id) => registry.original(id))
      .filter((b) => b !== undefined)
      .map((binding) => ({ binding, near: nearness(binding, stack) }))
      .filter((x) => x.near !== null)
      .sort((a, b) => a.binding.stage - b.binding.stage || (a.near ?? 0) - (b.near ?? 0))[0];
    const id = here?.binding.id ?? ids[0] ?? "";
    return !(registry.get(id)?.keys ?? []).some((k) => norm(k) === key);
  };

  const wrap = (extension: KernelExtension, source: string): KernelExtension => {
    const own: unknown = extension.config["addKeyboardShortcuts"];
    if (typeof own !== "function") return extension;
    const wrapped = extension.extend({
      addKeyboardShortcuts() {
        const editor = (this as unknown as { editor: TiptapEditor }).editor; // as-ok: every extension kind has it
        const table = own.call(this) as HandlerTable; // as-ok: TipTap's shortcut table
        return Object.fromEntries(
          Object.entries(table).map(([key, run]) => {
            const chord = norm(key);
            const ids = registry.boundBy(source, chord);
            const handler: Handler = () => run({ editor });
            for (const id of ids)
              if (!handlers.has(slot(id, chord))) handlers.set(slot(id, chord), handler);
            return [key, () => !rests(ids, chord, editor.state) && handler()];
          }),
        );
      },
    } as never); // as-ok: the config is generic over node, mark and extension
    // `extend` makes the original the parent; the copy would then run every inherited field twice.
    wrapped.parent = extension.parent;
    extension.child = null;
    return wrapped as KernelExtension; // as-ok: same class as the original
  };

  const adopt = (extension: KernelExtension): KernelExtension => {
    const { keys } = (extension.options ?? {}) as { keys?: Readonly<Record<string, string>> }; // as-ok: checked below
    const commands = new Map<string, string[]>();
    for (const [key, command] of Object.entries(keys ?? {}))
      commands.set(command, [...(commands.get(command) ?? []), key]);
    // The undo of an adapter answers to the ids of the built-in one; anything else is known by its own name.
    const source = commands.has("undo") || commands.has("redo") ? "history" : extension.name;
    for (const [command, bound] of commands) {
      const id = `${source}.${command}`;
      if (!registry.original(id))
        registry.add({
          id,
          keys: bound,
          description: command,
          stage: 6,
          command,
          source,
        });
    }
    return wrap(extension, source);
  };

  /** Handlers under the changed keys, rebuilt when the registry changes. */
  let built: { version: number; handle: ReturnType<typeof keydownHandler> } | null = null;
  const changed = (): ReturnType<typeof keydownHandler> => {
    if (built?.version === registry.version) return built.handle;
    const table = new Map<string, Handler[]>();
    for (const binding of registry.list()) {
      const first = registry.original(binding.id)?.keys.map(norm) ?? [];
      if (!registry.isChanged(binding.id)) continue;
      binding.keys.forEach((key, i) => {
        if (first.includes(norm(key))) return; // the feature's own key still works
        const handler = handlers.get(slot(binding.id, first[Math.min(i, first.length - 1)] ?? ""));
        if (handler) table.set(key, [...(table.get(key) ?? []), handler]);
      });
    }
    const handle = keydownHandler(
      Object.fromEntries([...table].map(([key, list]) => [key, () => list.some((run) => run())])),
    );
    built = { version: registry.version, handle };
    return handle;
  };

  const plugin = (name: string, priority: number, make: () => Plugin): KernelExtension =>
    KernelExtensionBuilder.create({ name, priority, addProseMirrorPlugins: () => [make()] });
  return {
    wrap,
    adopt,
    extensions: [
      plugin(
        "satrainShortcuts",
        10_000,
        () =>
          new Plugin({
            props: {
              handleKeyDown: (view, event) => registry.version > 0 && changed()(view, event),
            },
          }),
      ),
      plugin(
        "satrainShortcutsOff",
        -10_000,
        () =>
          new Plugin({
            props: {
              handleKeyDown(_view, event) {
                if (registry.version === 0) return false;
                const key = registry.keyOf(event);
                return NATIVE.test(key) && registry.isFreed(key);
              },
            },
          }),
      ),
    ],
  };
}
