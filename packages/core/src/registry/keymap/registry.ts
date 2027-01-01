import { SatrainError } from "../../internal/errors.ts";
import { eventKey, type KeyDescriptor, normalizeKey } from "./normalize.ts";
import { BROWSER_RESERVED } from "./reserved.ts";

/** Resolution stage of a binding: 3 modal context, 4 feature keymap, 5 atom/gap/block selection, 6 global. */
export type KeyStageId = 3 | 4 | 5 | 6;

/** One declared binding. */
export interface KeyBinding {
  readonly id: string;
  readonly keys: readonly string[];
  readonly description: string;
  readonly stage: KeyStageId;
  /** Node-type names (context stack) in which the binding applies; empty = everywhere. */
  readonly contexts?: readonly string[];
  readonly command?: string;
  /** Owning feature id. */
  readonly source: string;
}

/** A pair of bindings that cannot both win. */
export interface KeyConflict {
  readonly key: string;
  readonly a: KeyBinding;
  readonly b: KeyBinding;
}

/**
 * Keys by binding id (`"bold.toggleBold"`): other keys, or `false` to turn the shortcut off. The ids are those of
 * `editor.keymap.list()`.
 */
export type ShortcutOverrides = Readonly<Record<string, string | readonly string[] | false>>;

/** The keymap registry: add / remove / override by id, conflict and reserved-key checks. */
export interface KeymapRegistry {
  add(binding: KeyBinding): void;
  /** Take a binding out: its keys stop working. */
  remove(id: string): boolean;
  /**
   * Give a binding other keys. The new ones work at once and the old ones stop; no keys turn it off. A binding with
   * several first keys that do different things (headings 1 to 6) takes the new ones in the same order.
   */
  override(id: string, keys: readonly string[]): void;
  /** Give a binding its first keys back. */
  reset(id: string): void;
  /** The key that now does what `key` does at first (`null` = turned off). For hints next to a button. */
  current(key: string): string | null;
  /** The binding as it was declared, before any change. */
  original(id: string): KeyBinding | undefined;
  /** Does this key press belong to the binding now? */
  matches(id: string, event: KeyDescriptor): boolean;
  get(id: string): KeyBinding | undefined;
  list(): readonly KeyBinding[];
  /** Bindings matching a normalized key, ordered by specificity (contexts first). */
  lookup(key: string): readonly KeyBinding[];
  conflicts(): readonly KeyConflict[];
  /** Bindings that use browser-reserved shortcuts. */
  reserved(): readonly { binding: KeyBinding; key: string }[];
  readonly isMac: boolean;
}

/** What the engine asks of the registry besides: how a binding was declared, and what changed since. */
export interface RoutedKeymap extends KeymapRegistry {
  /** Were its keys changed, or was it turned off? */
  isChanged(id: string): boolean;
  /** Ids of a feature's bindings that have `key` (normalized) at first. */
  boundBy(source: string, key: string): readonly string[];
  /** Was `key` (normalized) taken from a binding, with no other one using it? */
  isFreed(key: string): boolean;
  /** Canonical name of a key press. */
  keyOf(event: KeyDescriptor): string;
  /** Goes up with every change after the features were registered. */
  readonly version: number;
}

/** Create a registry for a platform. */
export function createKeymapRegistry(
  isMac: boolean,
  overrides: ShortcutOverrides = {},
): KeymapRegistry {
  return createRoutedKeymap(isMac, overrides);
}

/** The registry of an editor. */
export function createRoutedKeymap(
  isMac: boolean,
  overrides: ShortcutOverrides = {},
): RoutedKeymap {
  const bindings = new Map<string, KeyBinding>();
  const originals = new Map<string, KeyBinding>();
  let version = 0;
  const norm = (spec: string): string => normalizeKey(spec, isMac);
  const reservedSet = new Set(BROWSER_RESERVED.map(norm));
  const overlap = (a: KeyBinding, b: KeyBinding): boolean => {
    const ca = a.contexts ?? [];
    const cb = b.contexts ?? [];
    // A binding with contexts is MORE SPECIFIC than one without and wins inside them (explainKey ranks by context
    // depth): only equally specific bindings conflict.
    return ca.length === 0 && cb.length === 0 ? true : ca.some((c) => cb.includes(c));
  };
  const registry: RoutedKeymap = {
    isMac,
    add(binding) {
      if (bindings.has(binding.id))
        throw new SatrainError("E_INVALID_ARGUMENT", `Duplicate key binding id "${binding.id}".`);
      bindings.set(binding.id, binding);
      originals.set(binding.id, binding);
      const wanted = Object.hasOwn(overrides, binding.id) ? overrides[binding.id] : undefined;
      if (wanted === undefined) return;
      registry.override(binding.id, wanted === false ? [] : [wanted].flat());
    },
    remove(id) {
      version++;
      return bindings.delete(id);
    },
    override(id, keys) {
      const prev = bindings.get(id) ?? originals.get(id);
      if (!prev)
        throw new SatrainError("E_NOT_FOUND", `Unknown key binding "${id}".`, {
          hint: "The ids are in editor.keymap.list(), for example bold.toggleBold.",
        });
      version++;
      bindings.set(id, { ...prev, keys });
    },
    reset(id) {
      const first = originals.get(id);
      if (first) registry.override(id, first.keys);
    },
    current(key) {
      for (const first of originals.values()) {
        const i = first.keys.findIndex((k) => norm(k) === norm(key));
        if (i < 0 || !registry.isChanged(first.id)) continue;
        const keys = bindings.get(first.id)?.keys ?? [];
        return keys[Math.min(i, keys.length - 1)] ?? null;
      }
      return key;
    },
    original: (id) => originals.get(id),
    isChanged: (id) => bindings.get(id)?.keys.join(" ") !== originals.get(id)?.keys.join(" "),
    boundBy: (source, key) =>
      [...originals.values()]
        .filter((b) => b.source === source && b.keys.some((k) => norm(k) === key))
        .map((b) => b.id),
    isFreed: (key) =>
      registry.lookup(key).length === 0 &&
      [...originals.values()].some((b) => b.keys.some((k) => norm(k) === key)),
    matches: (id, event) => {
      const key = eventKey(event, isMac);
      return (bindings.get(id)?.keys ?? []).some((k) => norm(k) === key);
    },
    keyOf: (event) => eventKey(event, isMac),
    get version() {
      return version;
    },
    get: (id) => bindings.get(id),
    list: () => [...bindings.values()],
    lookup(key) {
      return [...bindings.values()]
        .filter((b) => b.keys.some((k) => norm(k) === key))
        .sort((a, b) => a.stage - b.stage || (b.contexts?.length ?? 0) - (a.contexts?.length ?? 0));
    },
    conflicts() {
      const out: KeyConflict[] = [];
      const byKey = new Map<string, KeyBinding[]>();
      for (const b of bindings.values()) {
        for (const k of b.keys) {
          const key = norm(k);
          const list = byKey.get(key) ?? [];
          list.push(b);
          byKey.set(key, list);
        }
      }
      for (const [key, list] of byKey) {
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            const a = list[i];
            const b = list[j];
            if (a && b && a.id !== b.id && a.stage === b.stage && overlap(a, b))
              out.push({ key, a, b });
          }
        }
      }
      return out;
    },
    reserved() {
      const out: { binding: KeyBinding; key: string }[] = [];
      for (const b of bindings.values())
        for (const k of b.keys)
          if (reservedSet.has(norm(k))) out.push({ binding: b, key: norm(k) });
      return out;
    },
  };
  return registry;
}
