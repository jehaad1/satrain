import type { CommentStore } from "../comments/types.ts";
import type { Translator } from "../i18n/translator.ts";
import type { JSONObject } from "../internal/json.ts";
import type { KernelExtension } from "../kernel/index.ts";

/** A subscribable value (`useSyncExternalStore`-compatible). */
export interface Store<T> {
  getSnapshot(): T;
  subscribe(listener: () => void): () => void;
}

/** A tiny writable {@link Store}. */
export interface WritableStore<T> extends Store<T> {
  set(value: T): void;
}

/** Create a writable store (listeners run synchronously, only when the value changes). */
export function createStore<T>(initial: T): WritableStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => value,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next) {
      if (Object.is(next, value)) return;
      value = next;
      for (const l of [...listeners]) l();
    },
  };
}

/** Connection state of a sync adapter. */
export type SyncStatus = "idle" | "connecting" | "synced" | "syncing" | "offline" | "error";

/** Who the local user is (presence, comments, mentions). */
export interface UserRef {
  readonly id: string;
  readonly name: string;
  readonly avatarUrl?: string;
  readonly color?: string;
}

/** What an adapter can do (the UI adapts: no caret layer when `remoteCarets` is false). */
export interface SyncCapabilities {
  readonly remoteCarets: boolean | "approximate";
  readonly offline: boolean;
  readonly serverTransforms: boolean;
  /** Who owns undo: the editor (`pm`: only what this person did is undone, and nothing others wrote goes with it), the adapter (`yjs`), or nobody. */
  readonly undo: "pm" | "yjs" | "none";
}

/** A selection that survives concurrent edits: block id + character offset. */
export interface StableRange {
  /** `offset` counts from the start of the block's content; `-1` is before the block itself and `-2` behind it. */
  readonly start: { readonly blockId: string; readonly offset: number };
  readonly end: { readonly blockId: string; readonly offset: number };
  /** The caret is at `start`: the person selected toward the beginning. */
  readonly backward?: true;
  /** The table cells between the one that starts at `start` and the one that starts at `end`. */
  readonly cells?: true;
}

/** Another participant. */
export interface PresenceUser {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly avatarUrl?: string;
  readonly selection?: StableRange | null;
  readonly typing?: boolean;
  readonly focusedBlock?: string | null;
}

/** Remote presence channel (carets, selections, typing). */
export interface PresenceAdapter {
  /** Everyone but me. */
  readonly users: Store<readonly PresenceUser[]>;
  setLocal(state: {
    selection?: StableRange | null;
    typing?: boolean;
    focusedBlock?: string | null;
  }): void;
  destroy?(): void;
}

/** What an adapter gets once the editor exists. */
export interface SyncHost {
  /** Run `fn` with the current engine state and a way to apply a transaction as REMOTE (bypasses mode guards, no id assignment). */
  readonly kernel: import("../kernel/index.ts").Kernel;
  /** Notified after every applied transaction (local or remote). */
  subscribe(listener: () => void): () => void;
  isDestroyed(): boolean;
  /** Validate/sanitize a document like any untrusted load (schema, URL policy, fresh block ids). */
  load(json: JSONObject): JSONObject;
  /** The editor's messages in its language: `lock(host.t.t("sync.denied"))`. */
  readonly t: Translator;
  /** Switch the editor to read-only with a reason (a peer needs a newer schema, the server rejected us, …). */
  lock(reason: string): void;
  /** Replace the document with `json` as a local change (seeding a new shared document). */
  setContent(json: JSONObject): void;
}

/** The sync contract: transports implement this; the editor never depends on a transport. */
export interface SyncAdapter {
  readonly kind: "yjs" | "ot" | "custom";
  readonly capabilities: SyncCapabilities;
  /** Engine extensions to add (collab plugin, …); history is configured per `capabilities.undo`. */
  extensions(ctx: { readonly user?: UserRef }): readonly KernelExtension[];
  /** The document the editor starts from (OT: the server snapshot); `null` = use the editor's own content. */
  readonly initial?: JSONObject | null;
  /** Called once the editor is ready. */
  attach?(host: SyncHost): void;
  readonly status: Store<SyncStatus>;
  /** Local changes not yet acknowledged (drives "Saving…" and the `beforeunload` guard). */
  readonly pending: Store<number>;
  /** `false` while this device cannot keep what is written (its storage is full or closed). */
  readonly keeps?: Store<boolean>;
  readonly presence?: PresenceAdapter;
  /** Threads kept with the shared document; an editor without a store of its own (`comments`) uses them. */
  readonly comments?: CommentStore;
  /** Adapters that own undo report what is available, from the engine state. */
  undoState?(state: unknown): { readonly canUndo: boolean; readonly canRedo: boolean };
  /** Resolves when nothing is pending, rejects after the adapter gave up. */
  flush(): Promise<void>;
  destroy(): void;
}
