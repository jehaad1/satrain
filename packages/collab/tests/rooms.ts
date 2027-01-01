import { createEditor, type JSONObject, memoryKeyValue, type SatrainEditor } from "@satrain/core";
import { type RoomSync, type RoomSyncOptions, roomSync } from "../src/index.ts";
import { createRoomServer, type RoomServerOptions, type RoomStore } from "../src/server.ts";
import { sleep } from "./helpers.ts";

/** A store in memory whose writes can be slow or fail. */
export function memoryRooms(): RoomStore & {
  fail: boolean;
  delay: number;
  readonly rooms: Map<string, Uint8Array[]>;
} {
  const rooms = new Map<string, Uint8Array[]>();
  return {
    rooms,
    fail: false,
    delay: 0,
    async load(room) {
      return [...(rooms.get(room) ?? [])];
    },
    async append(room, update) {
      if (this.delay > 0) await sleep(this.delay);
      if (this.fail) throw new Error("disk is full");
      rooms.set(room, [...(rooms.get(room) ?? []), update]);
    },
    async compact(room, state) {
      rooms.set(room, [state]);
    },
  };
}

/** A server and the lines to it: each message takes `lag()` ms and keeps its order, as on a real socket. */
export function world(options: RoomServerOptions & { lag?: () => number } = {}) {
  const lag = options.lag ?? (() => 0);
  let server = createRoomServer(options);
  const sockets = new Set<FakeSocket>();
  /** Names of people who are cut off. */
  const cut = new Set<string>();

  class FakeSocket {
    binaryType = "arraybuffer";
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: ArrayBuffer }) => void) | null = null;
    onclose: ((event: { code: number; reason: string }) => void) | null = null;
    onerror: (() => void) | null = null;
    readonly who: string;
    private up: Promise<unknown> = Promise.resolve();
    private down: Promise<unknown> = Promise.resolve();
    private gone = false;
    private connection: ReturnType<typeof server.connect> | null = null;
    constructor(url: string) {
      const at = new URL(url);
      this.who = at.searchParams.get("who") ?? "";
      const room = decodeURIComponent(at.pathname.slice(1));
      const to = server;
      sockets.add(this);
      setTimeout(() => {
        if (cut.has(this.who)) return this.end(1006, "");
        if (at.searchParams.has("refused")) return this.end(4403, "no access");
        this.connection = to.connect(
          {
            send: (m) => this.later("down", () => this.onmessage?.({ data: m.slice().buffer })),
            close: (code = 1000, reason = "") => this.end(code, reason),
          },
          room,
          { readOnly: at.searchParams.has("reader") },
        );
        this.onopen?.();
      }, lag());
    }
    private later(way: "up" | "down", work: () => void): void {
      this[way] = Promise.all([this[way], sleep(lag())]).then(() => {
        if (!this.gone) work();
      });
    }
    send(m: Uint8Array): void {
      const copy = m.slice();
      this.later("up", () => this.connection?.receive(copy));
    }
    end(code: number, reason: string): void {
      if (this.gone) return;
      this.gone = true;
      sockets.delete(this);
      this.connection?.close();
      this.onclose?.({ code, reason });
    }
    close(): void {
      this.gone = true;
      sockets.delete(this);
      this.connection?.close();
    }
  }

  const editors = new Set<SatrainEditor>();
  return {
    get server() {
      return server;
    },
    cut(who: string) {
      cut.add(who);
      for (const s of [...sockets]) if (s.who === who) s.end(1006, "");
    },
    back(who: string) {
      cut.delete(who);
    },
    /** The process dies without a word and another one starts on the same store. */
    crash() {
      const old = [...sockets];
      server = createRoomServer(options);
      for (const s of old) s.end(1006, "");
    },
    join(
      who: string,
      o: Partial<RoomSyncOptions> & { query?: string; editor?: JSONObject } = {},
    ): { readonly editor: SatrainEditor; readonly sync: RoomSync } {
      const { query = "", editor: _e, ...rest } = o;
      const sync = roomSync({
        room: "r",
        url: `ws://test/?who=${who}${query}`.replace("/?", "?"),
        user: { id: who, name: who },
        store: false,
        tabs: false,
        retryMs: { min: 5, max: 20 },
        WebSocket: FakeSocket as unknown as typeof WebSocket,
        ...rest,
      });
      const editor = createEditor({ preset: "blocks", sync, user: { id: who, name: who } });
      const el = document.createElement("div");
      document.body.append(el);
      editor.mount(el);
      editors.add(editor);
      return { editor, sync };
    },
    async end() {
      for (const e of editors) if (!e.isDestroyed) e.destroy();
      await server.close();
      document.body.replaceChildren();
    },
  };
}

export { memoryKeyValue };
