import {
  CURRENT_SCHEMA_VERSION,
  indexedDbKeyValue,
  type JSONObject,
  type KeyValueStore,
  SatrainError,
  type UserRef,
} from "@satrain/core";
import { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import { yjsCommentStore } from "./comment-store.ts";
import { keptTruth } from "./kept.ts";
import { yjsStorePersistence } from "./persistence.ts";
import { colorFor } from "./presence.ts";
import { createRoomProvider } from "./room-provider.ts";
import { type YjsSync, yjsSync } from "./yjs.ts";

/** Options of {@link roomSync}. */
export interface RoomSyncOptions {
  /** Name of the document. Everyone who opens the same room writes in the same document. */
  readonly room: string;
  /**
   * Address of a server that speaks the y-websocket protocol, such as the one of `@satrain/collab/server`:
   * `wss://example.com/rooms`. A function is asked before every try to connect, for a fresh token. Without it the room
   * is shared by the tabs of this browser.
   */
  readonly url?: string | (() => string | Promise<string>);
  /** Who this is, for the others: name, color and picture. Without it the person is a guest. */
  readonly user?: UserRef;
  /** What a new document starts with. It is used once: only in a room that is still empty. */
  readonly content?: JSONObject | (() => JSONObject);
  /**
   * Where the document is kept on this device, so that it opens offline and nothing typed is lost with the page.
   * Default: IndexedDB. `false` keeps nothing.
   */
  readonly store?: KeyValueStore | false;
  /** Share with the other tabs of this browser. Default: `true`. */
  readonly tabs?: boolean;
  /** Comments of the room, shared and kept like the text. Default: `true`; `comments` of the editor goes before it. */
  readonly comments?: boolean;
  /** Called when the device cannot keep the document (storage is full or closed). */
  readonly onStoreError?: (error: unknown) => void;
  /** Pauses between tries to connect. Default: 300 ms, growing to 8 s. */
  readonly retryMs?: { readonly min: number; readonly max: number };
  /** WebSocket to use where the platform has none of its own. */
  readonly WebSocket?: typeof WebSocket;
}

/** A shared document: pass it as `sync` to one editor. */
export interface RoomSync extends YjsSync {
  /** The Yjs document. */
  readonly doc: Y.Doc;
}

/** Can this page keep data? Reading `indexedDB` itself throws in a sandboxed frame. */
function deviceStore(): KeyValueStore | null {
  try {
    return globalThis.indexedDB ? indexedDbKeyValue({ name: "satrain-rooms" }) : null;
  } catch {
    return null;
  }
}

/**
 * Writing together in one line: the tabs of a browser without any server, everyone else with one. Cursors, names,
 * offline work, the first content and undo of only your own changes are included.
 * @example
 * ```tsx
 * import { useRoom } from "@satrain/collab";
 * import { Editor } from "@satrain/react";
 *
 * export function Notes() {
 *   const sync = useRoom({ room: "notes", user: { id: "u1", name: "Sara" } });
 *   return <Editor sync={sync} />;
 * }
 * ```
 * @since 0.1.0
 */
export function roomSync(options: RoomSyncOptions): RoomSync {
  const doc = new Y.Doc();
  const awareness = new Awareness(doc);
  const provider = createRoomProvider({
    doc,
    awareness,
    room: options.room,
    url: options.url ?? null,
    ...(options.tabs !== undefined ? { tabs: options.tabs } : {}),
    ...(options.retryMs ? { retryMs: options.retryMs } : {}),
    ...(options.WebSocket ? { WebSocket: options.WebSocket } : {}),
  });
  const store = options.store === false ? null : (options.store ?? deviceStore());
  const { content } = options;
  /** Client ids of the last visits from this device: what was typed offline, before a reload, is still ours. */
  const own = new Set<number>();
  const remember = async (): Promise<void> => {
    if (!store) return;
    const key = `room:${options.room}:own`;
    const before = await store.get<readonly number[]>(key);
    if (Array.isArray(before)) for (const id of before) own.add(id);
    await store.set(key, [...own, doc.clientID].slice(-20));
  };
  // Built when an editor takes the room: React makes one twice, and the one it throws away must open and read nothing.
  let device: ReturnType<ReturnType<typeof yjsStorePersistence>> | null = null;
  let start: () => void = () => undefined;
  const whenLoaded = new Promise<void>((resolve) => {
    start = resolve;
  });
  const guest = (client: number): string => `guest-${client}`;
  const user: UserRef = options.user ?? { id: guest(doc.clientID), name: "Guest" };
  const comments =
    options.comments === false
      ? null
      : yjsCommentStore({
          doc,
          user: { ...user, color: user.color ?? colorFor(user.id) },
          isMine: (id) => !options.user && [...own].some((client) => id === guest(client)),
        });
  const base = yjsSync({
    doc,
    provider,
    awareness,
    user,
    version: { schema: CURRENT_SCHEMA_VERSION },
    own,
    persistence: () => ({ whenLoaded, destroy: () => device?.destroy() }),
    ...(content
      ? {
          seed: {
            creator: true,
            shared: true,
            content: typeof content === "function" ? content : () => content,
          },
        }
      : {}),
  });
  const kept = keptTruth(base, options.url !== undefined);
  return {
    ...base,
    status: kept.status,
    pending: kept.pending,
    keeps: kept.keeps,
    doc,
    ...(comments ? { comments } : {}),
    capabilities: { ...base.capabilities, offline: store !== null },
    attach(host) {
      base.attach?.(host);
      if (device) return;
      device = store
        ? yjsStorePersistence(store, `room:${options.room}`, {
            onError: (error) => options.onStoreError?.(error),
            onWrite: kept.wrote,
          })(doc)
        : null;
      // The stored state first: then the server gets in one go what was written while it was away.
      const visits = remember().catch((error: unknown) => options.onStoreError?.(error));
      void Promise.all([device?.whenLoaded, visits]).then(() => {
        start();
        if (!host.isDestroyed()) provider.connect();
      });
    },
    async flush() {
      await base.flush();
      // Without a server it is this device that has it, or nobody.
      if (options.url !== undefined) return;
      await device?.flush();
      if (!kept.keeps.getSnapshot())
        throw new SatrainError("E_STORE", "This device could not keep the document.");
    },
    destroy() {
      kept.destroy();
      comments?.destroy();
      base.destroy();
      provider.destroy();
      awareness.destroy();
      doc.destroy();
    },
  };
}
