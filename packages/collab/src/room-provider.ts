import {
  type Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from "y-protocols/awareness";
import * as Y from "yjs";
import { type Line, openLine } from "./room-link.ts";
import { encode, MESSAGE, type Reader, reader, SYNC } from "./wire.ts";
import type { YProviderLike } from "./yjs.ts";

/** Options of {@link createRoomProvider}. */
export interface RoomProviderOptions {
  readonly doc: Y.Doc;
  readonly awareness: Awareness;
  readonly room: string;
  /** Address of the server (`wss://…`), or a function that gives it (asked before every try). `null` = tabs only. */
  readonly url: string | (() => string | Promise<string>) | null;
  /** Talk to the other tabs of this browser. Default: `true`. */
  readonly tabs?: boolean;
  readonly retryMs?: { readonly min: number; readonly max: number };
  readonly WebSocket?: typeof WebSocket;
  readonly BroadcastChannel?: typeof BroadcastChannel;
}

/** A Yjs provider for a room: the other tabs of this browser, and a server when there is one. */
export interface RoomProvider extends YProviderLike {
  readonly awareness: Awareness;
  readonly synced: boolean;
  connect(): void;
  destroy(): void;
}

type Listener = (value: never) => void;

/** How long a room without a server waits for another tab to answer before it counts as alone. */
const ALONE_AFTER = 150;

interface AwarenessChange {
  readonly added: readonly number[];
  readonly updated: readonly number[];
  readonly removed: readonly number[];
}

/** Connect a document to a room. Nothing is sent before `connect()`. */
export function createRoomProvider(o: RoomProviderOptions): RoomProvider {
  const { doc, awareness, room } = o;
  const listeners = new Map<string, Set<Listener>>();
  const emit = (event: string, value: unknown): void => {
    for (const l of [...(listeners.get(event) ?? [])]) l(value as never);
  };
  let synced = false;
  let line: Line | null = null;
  let channel: BroadcastChannel | null = null;
  let connected = false;
  let alone: ReturnType<typeof setTimeout> | undefined;
  /** Who is here through the server; the others of the list are tabs of this browser. */
  const byServer = new Set<number>();

  // What the server has stored: every change of ours has a number, `echo` brings back the last one it has.
  let made = 0;
  let stored = 0;
  let asked = 0;
  let echoes = false;
  const count = (): void => {
    if (echoes) emit("unsyncedChanges", made - stored);
  };
  const ask = (): void => {
    asked = made;
    line?.send(encode(MESSAGE.echo, made));
  };

  const setSynced = (): void => {
    if (synced) return;
    synced = true;
    emit("sync", true);
  };
  const state = (): Uint8Array<ArrayBuffer> =>
    encode(MESSAGE.sync, SYNC.state, Y.encodeStateVector(doc));
  /** Me, as the others see me. Everyone speaks for themselves only. */
  const people = (): Uint8Array<ArrayBuffer> =>
    encode(MESSAGE.awareness, encodeAwarenessUpdate(awareness, [awareness.clientID]));
  const post = (message: Uint8Array<ArrayBuffer>): void => channel?.postMessage(message);

  const onSync = (
    r: Reader,
    reply: (m: Uint8Array<ArrayBuffer>) => void,
    server: boolean,
  ): void => {
    const step = r.number();
    if (step === SYNC.state) {
      reply(encode(MESSAGE.sync, SYNC.missing, Y.encodeStateAsUpdate(doc, r.bytes())));
      if (server) ask();
      return;
    }
    Y.applyUpdate(doc, r.bytes(), provider);
    if (step === SYNC.missing && (server || o.url === null)) setSynced();
  };
  const receive = (
    message: Uint8Array,
    reply: (m: Uint8Array<ArrayBuffer>) => void,
    server: boolean,
  ): void => {
    const r = reader(message);
    const type = r.number();
    if (type === MESSAGE.sync) onSync(r, reply, server);
    else if (type === MESSAGE.awareness)
      applyAwarenessUpdate(awareness, r.bytes(), server ? line : channel);
    else if (type === MESSAGE.queryAwareness) reply(people());
    else if (type === MESSAGE.auth)
      refuse(new TextDecoder().decode(r.number() === 0 ? r.bytes() : undefined));
    else if (type === MESSAGE.echo && server) {
      stored = Math.max(stored, r.number());
      echoes = true;
      count();
      if (made > stored && asked < made) ask();
    }
  };
  const safely = (work: () => void): void => {
    try {
      work();
    } catch (error) {
      emit("error", error); // one message nobody can read must not stop the ones after it
    }
  };

  const refuse = (reason: string): void => {
    line?.close();
    line = null;
    emit("authenticationFailed", { reason });
  };

  const onUpdate = (update: Uint8Array, origin: unknown): void => {
    if (origin === provider) return;
    made++;
    const message = encode(MESSAGE.sync, SYNC.update, update);
    line?.send(message);
    post(message);
    count();
    if (line?.open && asked <= stored) ask(); // one question at a time: the answer to it asks the next
  };
  const onPeople = ({ added, updated, removed }: AwarenessChange, origin: unknown): void => {
    if (origin !== null && origin === line)
      for (const id of [...added, ...updated]) byServer.add(id);
    for (const id of removed) byServer.delete(id);
    if (![...added, ...updated, ...removed].includes(awareness.clientID)) return;
    line?.send(people());
    post(people());
  };
  /** The page goes away: the others see it at once, not when its caret has timed out. */
  const onHide = (): void => {
    const gone = encode(
      MESSAGE.awareness,
      encodeAwarenessUpdate(awareness, [awareness.clientID], new Map()),
    );
    line?.send(gone);
    post(gone);
  };
  /** Who I am, as news (`onPeople` sends it). */
  const sayHello = (): void => {
    const local = awareness.getLocalState();
    if (local) awareness.setLocalState(local);
  };
  const onShow = (): void => {
    // Back from the back/forward cache or a freeze: say hello again and catch up.
    sayHello();
    post(state());
  };

  const openChannel = (): void => {
    const Channel = o.BroadcastChannel ?? globalThis.BroadcastChannel;
    if (o.tabs === false || Channel === undefined) return;
    channel = new Channel(`satrain:${typeof o.url === "string" ? o.url : ""}:${room}`);
    channel.onmessage = (event: MessageEvent<unknown>) => {
      if (event.data instanceof Uint8Array)
        safely(() => receive(event.data as Uint8Array, post, false)); // as-ok: checked on the line above
    };
    post(state());
    post(encode(MESSAGE.sync, SYNC.missing, Y.encodeStateAsUpdate(doc)));
    post(encode(MESSAGE.queryAwareness));
    post(people());
  };
  const openServer = (url: NonNullable<RoomProviderOptions["url"]>): void => {
    const Socket = o.WebSocket ?? globalThis.WebSocket;
    line = openLine({
      address: async () => {
        const base = typeof url === "string" ? url : await url();
        const at = base.search(/[?#]/);
        const [path, rest] = at < 0 ? [base, ""] : [base.slice(0, at), base.slice(at)];
        return `${path.replace(/\/+$/, "")}/${encodeURIComponent(room)}${rest}`;
      },
      WebSocket: Socket,
      retryMs: o.retryMs ?? { min: 300, max: 8000 },
      onOpen: () => {
        emit("status", { status: "connected" });
        line?.send(state());
        // Said anew: the server knows my last words from before the line broke, and would not take them for news.
        sayHello();
      },
      onMessage: (message) => safely(() => receive(message, (m) => line?.send(m), true)),
      onClose: (denied) => {
        synced = false;
        asked = stored;
        const gone = [...byServer].filter((id) => id !== awareness.clientID);
        removeAwarenessStates(awareness, gone, "gone");
        // Forgotten altogether: when the line is back the server tells the same states again, and they count as new.
        for (const id of gone) awareness.meta.delete(id);
        byServer.clear();
        if (denied !== null) refuse(denied);
        else emit("status", { status: "disconnected" });
      },
      onQuiet: ask,
    });
  };

  const provider: RoomProvider = {
    awareness,
    get synced() {
      return synced;
    },
    on(event, listener) {
      const set = listeners.get(event) ?? new Set();
      set.add(listener);
      listeners.set(event, set);
    },
    off(event, listener) {
      listeners.get(event)?.delete(listener);
    },
    connect() {
      if (connected) return;
      connected = true;
      doc.on("update", onUpdate);
      awareness.on("update", onPeople);
      globalThis.addEventListener?.("pagehide", onHide);
      globalThis.addEventListener?.("pageshow", onShow);
      openChannel();
      if (o.url !== null) openServer(o.url);
      else alone = setTimeout(setSynced, channel ? ALONE_AFTER : 0);
    },
    destroy() {
      if (!connected) return;
      connected = false;
      clearTimeout(alone);
      onHide();
      doc.off("update", onUpdate);
      awareness.off("update", onPeople);
      globalThis.removeEventListener?.("pagehide", onHide);
      globalThis.removeEventListener?.("pageshow", onShow);
      line?.close();
      channel?.close();
      line = null;
      channel = null;
      listeners.clear();
    },
  };
  return provider;
}
