import { Awareness, encodeAwarenessUpdate } from "y-protocols/awareness";
import * as Y from "yjs";
import { createPeople, type People } from "./people.ts";
import { encode, MESSAGE, reader, SYNC } from "./wire.ts";
import { cleansDeep } from "./words/deep.ts";
import { keepsBlocks } from "./words/late.ts";

/** Where a server keeps its rooms. Every part may be slow; the client is told "saved" only after `append` is done. */
export interface RoomStore {
  /** Every update of a room, in any order (empty for a new one). */
  load(room: string): Promise<readonly Uint8Array[]>;
  /** Keep one more update. */
  append(room: string, update: Uint8Array): Promise<void>;
  /** Replace what `load` gives by one update that has it all. Called when the last person leaves. */
  compact?(room: string, state: Uint8Array): Promise<void>;
}

/** One person's connection: the few members of a WebSocket the server uses (`ws`, Bun, Deno, Cloudflare). */
export interface RoomSocket {
  send(message: Uint8Array<ArrayBuffer>): void;
  close(code?: number, reason?: string): void;
}

/** A connection in a room. Hand it the messages of the socket, and tell it when the socket closes. */
export interface RoomConnection {
  receive(message: ArrayBuffer | Uint8Array): void;
  close(): void;
}

/** A server of rooms, for any runtime. */
export interface RoomServer {
  /** `readOnly` people see everything and change nothing. */
  connect(
    socket: RoomSocket,
    room: string,
    options?: { readonly readOnly?: boolean },
  ): RoomConnection;
  /** Store what is open and let go of it. */
  close(): Promise<void>;
  /** Rooms in memory now. */
  readonly rooms: readonly string[];
}

/** Options of {@link createRoomServer}. */
export interface RoomServerOptions {
  readonly store?: RoomStore;
  /** Larger messages close the connection, and so does more than this before the room is open. Default: 16 MB. */
  readonly maxMessageBytes?: number;
  /** How long an empty room stays in memory, ms. Default: 10 000. */
  readonly keepMs?: number;
  readonly onError?: (error: unknown, room: string) => void;
}

interface Room {
  readonly doc: Y.Doc;
  readonly awareness: Awareness;
  readonly members: Set<RoomSocket>;
  readonly people: People<RoomSocket>;
  readonly ready: Promise<void>;
  readonly writes: Writes;
  leave: ReturnType<typeof setTimeout> | undefined;
}

const STORED = "satrain:stored";
const RETRY_MS = 1000;

/** The writes of a room: one after the other, tried again until they succeed. */
interface Writes {
  add(update: Uint8Array): void;
  /** Run `then` once everything added so far is stored. */
  after(then: () => void): void;
  /** Resolves when nothing waits, or after one more try that failed. */
  settle(): Promise<void>;
}

function createWrites(
  append: ((update: Uint8Array) => Promise<void>) | null,
  onError: (error: unknown) => void,
): Writes {
  const queue: Uint8Array[] = [];
  const waiting: (() => void)[] = [];
  let running: Promise<void> | null = null;
  let retry: ReturnType<typeof setTimeout> | undefined;
  /** `false` = it failed and will be tried again later. */
  const run = async (): Promise<boolean> => {
    clearTimeout(retry);
    try {
      while (append && queue.length > 0) {
        const taken = queue.length;
        await append(taken === 1 ? (queue[0] as Uint8Array) : Y.mergeUpdates(queue.slice())); // as-ok: counted above
        queue.splice(0, taken);
      }
      for (const then of waiting.splice(0)) then();
      return true;
    } catch (error) {
      onError(error);
      retry = setTimeout(pump, RETRY_MS);
      return false;
    }
  };
  const pump = (): Promise<void> => {
    running ??= run().then((stored) => {
      running = null;
      // Added after the last look at the queue: nobody else would start again for it.
      if (stored && queue.length > 0) void pump();
    });
    return running;
  };
  return {
    add(update) {
      if (!append) return;
      queue.push(update);
      void pump();
    },
    after(then) {
      if (queue.length === 0) then();
      else waiting.push(then);
    },
    async settle() {
      await running;
      if (queue.length > 0) await pump();
      clearTimeout(retry);
    },
  };
}

/**
 * A server for `roomSync` and any other client of the y-websocket protocol. It needs no framework: give it each socket
 * with the name of its room. Decide who may enter before you call `connect`, and close the socket with 4403 for the rest.
 * @example
 * ```ts
 * import { createRoomServer } from "@satrain/collab/server";
 * import { WebSocketServer } from "ws";
 *
 * const rooms = createRoomServer();
 * new WebSocketServer({ port: 1234 }).on("connection", (socket, request) => {
 *   let room = "";
 *   try {
 *     room = decodeURIComponent((request.url ?? "/").slice(1));
 *   } catch {
 *     return socket.close(1008, "That address is not one of a document.");
 *   }
 *   const connection = rooms.connect(socket, room);
 *   socket.on("message", (data: Uint8Array) => connection.receive(data));
 *   socket.on("close", () => connection.close());
 * });
 * ```
 * @since 0.1.0
 */
export function createRoomServer(options: RoomServerOptions = {}): RoomServer {
  const { store } = options;
  const most = options.maxMessageBytes ?? 16 * 1024 * 1024;
  const rooms = new Map<string, Room>();
  /** Rooms that are being stored away: who opens one again waits, or the store would give it without its last words. */
  const closing = new Map<string, Promise<void>>();

  const open = (name: string): Room => {
    const doc = new Y.Doc();
    cleansDeep(doc);
    const awareness = new Awareness(doc);
    awareness.setLocalState(null);
    const members: Room["members"] = new Set();
    const send = (socket: RoomSocket, message: Uint8Array<ArrayBuffer>): void => {
      try {
        socket.send(message);
      } catch (error) {
        options.onError?.(error, name); // its `close` will follow
      }
    };
    const tell = (message: Uint8Array<ArrayBuffer>, except?: unknown): void => {
      for (const socket of members) if (socket !== except) send(socket, message);
    };
    const room: Room = {
      doc,
      awareness,
      members,
      people: createPeople(awareness, (line) => send(line, encode(MESSAGE.queryAwareness))),
      ready: (async () => {
        await closing.get(name);
        for (const update of (await store?.load(name)) ?? []) Y.applyUpdate(doc, update, STORED);
        // Only now: what was stored is cleaned up as usual.
        keepsBlocks(doc);
      })(),
      writes: createWrites(store ? (update) => store.append(name, update) : null, (error) =>
        options.onError?.(error, name),
      ),
      leave: undefined,
    };
    doc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin === STORED) return;
      tell(encode(MESSAGE.sync, SYNC.update, update), origin);
      room.writes.add(update);
    });
    awareness.on(
      "update",
      (change: {
        readonly added: number[];
        readonly updated: number[];
        readonly removed: number[];
      }) => {
        const ids = [...change.added, ...change.updated, ...change.removed];
        // To the sender as well: for clients without `echo` it is the sign that the line is alive.
        tell(encode(MESSAGE.awareness, encodeAwarenessUpdate(awareness, ids)));
      },
    );
    room.ready.catch((error: unknown) => {
      options.onError?.(error, name);
      for (const socket of members) socket.close(1011, "The document could not be opened.");
      rooms.delete(name);
    });
    rooms.set(name, room);
    return room;
  };

  const shut = (name: string, room: Room): Promise<void> => {
    clearTimeout(room.leave);
    rooms.delete(name);
    const done = (async () => {
      try {
        await room.ready;
        await room.writes.settle();
        // Another process may have stored more in the meantime (a new version takes over from this one).
        for (const update of (await store?.load(name)) ?? [])
          Y.applyUpdate(room.doc, update, STORED);
        await store?.compact?.(name, Y.encodeStateAsUpdate(room.doc));
      } catch (error) {
        options.onError?.(error, name);
      }
      room.awareness.destroy();
      room.doc.destroy();
    })();
    const tracked = done.finally(() => {
      if (closing.get(name) === tracked) closing.delete(name);
    });
    closing.set(name, tracked);
    return tracked;
  };

  const handle = (room: Room, socket: RoomSocket, message: Uint8Array, readOnly: boolean): void => {
    const { doc, awareness, people } = room;
    const r = reader(message);
    const type = r.number();
    if (type === MESSAGE.sync) {
      const step = r.number();
      const bytes = r.bytes();
      if (step === SYNC.state)
        socket.send(encode(MESSAGE.sync, SYNC.missing, Y.encodeStateAsUpdate(doc, bytes)));
      else if (!readOnly) Y.applyUpdate(doc, bytes, socket);
      else if (step === SYNC.update)
        socket.send(encode(MESSAGE.auth, 0, new TextEncoder().encode("read-only")));
    } else if (type === MESSAGE.awareness) people.hear(socket, r.bytes());
    else if (type === MESSAGE.queryAwareness)
      socket.send(
        encode(
          MESSAGE.awareness,
          encodeAwarenessUpdate(awareness, [...awareness.getStates().keys()]),
        ),
      );
    else if (type === MESSAGE.echo) {
      const answer = encode(MESSAGE.echo, r.number());
      room.writes.after(() => {
        if (room.members.has(socket)) socket.send(answer);
      });
    }
  };

  return {
    get rooms() {
      return [...rooms.keys()];
    },
    connect(socket, name, o) {
      const room = rooms.get(name) ?? open(name);
      clearTimeout(room.leave);
      room.members.add(socket);
      const early: Uint8Array[] = [];
      let waiting = 0;
      let live = false;
      const take = (message: Uint8Array): void => {
        try {
          handle(room, socket, message, o?.readOnly === true);
        } catch (error) {
          options.onError?.(error, name);
          socket.close(1003, "That message could not be read.");
        }
      };
      room.ready.then(
        () => {
          if (!room.members.has(socket)) return;
          socket.send(encode(MESSAGE.sync, SYNC.state, Y.encodeStateVector(room.doc)));
          const here = [...room.awareness.getStates().keys()];
          if (here.length > 0)
            socket.send(encode(MESSAGE.awareness, encodeAwarenessUpdate(room.awareness, here)));
          live = true;
          for (const message of early.splice(0)) take(message);
        },
        () => undefined, // told by the room itself
      );
      return {
        receive(data) {
          const message = data instanceof Uint8Array ? data : new Uint8Array(data);
          if (!room.members.has(socket)) return; // said before its line closed, heard after it
          if (message.length > most) socket.close(1009, "That message is too large.");
          else if (live) take(message);
          else {
            // Together no more than one message may have; each counts for a little more than it holds.
            waiting += message.length + 64;
            if (waiting <= most + 6400) early.push(message.slice());
            else {
              early.length = 0;
              socket.close(1009, "Too much was sent before the document was open.");
            }
          }
        },
        close() {
          if (!room.members.delete(socket)) return;
          room.people.leave(socket);
          if (room.members.size > 0) return;
          room.leave = setTimeout(() => {
            if (room.members.size === 0) void shut(name, room);
          }, options.keepMs ?? 10_000);
        },
      };
    },
    async close() {
      await Promise.all([...rooms].map(([name, room]) => shut(name, room)));
    },
  };
}
