// @vitest-environment jsdom
import { build, createEditor, type SatrainEditor } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { roomSync } from "../src/index.ts";
import { createRoomServer } from "../src/server.ts";
import { encode, MESSAGE, reader, SYNC } from "../src/wire.ts";
import { sleep } from "./helpers.ts";
import { memoryKeyValue, memoryRooms, world } from "./rooms.ts";

let w: ReturnType<typeof world>;
afterEach(() => w?.end());
const content = build.doc(build.h(1, build.text("Plan")), build.p(build.text("first")));
const typeAtEnd = (e: SatrainEditor, text: string): void => {
  e.focus("end");
  e.tiptap.commands.insertContent(text);
};
const ids = (e: SatrainEditor): string[] => e.blocks.list().map((b) => b.id);
const until = (check: () => void): Promise<void> => vi.waitFor(check, { timeout: 5000 });

describe("EC-SYN-42 · a room", () => {
  it("messages survive the codec, also large numbers and nested bytes", () => {
    for (const n of [0, 127, 128, 300, 2 ** 31, 2 ** 40 + 5]) {
      const r = reader(encode(n, Uint8Array.from([1, 2, 3]), 7));
      expect([r.number(), [...r.bytes()], r.number(), r.done]).toEqual([n, [1, 2, 3], 7, true]);
    }
    expect(() => reader(encode(5)).bytes()).toThrow();
  });

  it("two people who open a new room at the same moment get one copy of the first content, with the same ids", async () => {
    w = world({ lag: () => 3 });
    const [a, b] = [w.join("ada", { content }), w.join("bob", { content })];
    await until(() => {
      expect(a.editor.getText()).toContain("first");
      expect(b.editor.getText()).toContain("first");
    });
    await sleep(40);
    expect(a.editor.blocks.list()).toHaveLength(2);
    expect(ids(a.editor)).toEqual(ids(b.editor));
    expect(new Set(ids(a.editor)).size).toBe(2);
    const late = w.join("cam", { content });
    await until(() => expect(late.editor.getText()).toContain("first"));
    typeAtEnd(late.editor, "!");
    await until(() => expect(a.editor.getText()).toContain("first!"));
    expect(a.editor.blocks.list()).toHaveLength(2);
  });

  it("the status is honest: not saved until the server has stored it, also after a failed write", async () => {
    const store = memoryRooms();
    w = world({ store });
    const a = w.join("ada", { content });
    await until(() => expect(a.sync.status.getSnapshot()).toBe("synced"));
    await a.sync.flush();
    store.fail = true;
    typeAtEnd(a.editor, " more");
    await sleep(60);
    expect(a.sync.pending.getSnapshot()).toBeGreaterThan(0);
    store.fail = false;
    await a.sync.flush();
    expect(a.sync.pending.getSnapshot()).toBe(0);
    w.crash();
    const b = w.join("bob");
    await until(() => expect(b.editor.getText()).toContain("first more"));
  });

  it("written offline, the page closed and opened again: it arrives when the line is back", async () => {
    w = world();
    const store = memoryKeyValue();
    const a = w.join("ada", { content, store });
    const b = w.join("bob");
    await until(() => expect(b.editor.getText()).toContain("first"));
    w.cut("ada");
    await until(() => expect(a.sync.status.getSnapshot()).toBe("offline"));
    typeAtEnd(a.editor, " offline words");
    await sleep(20);
    a.editor.destroy();
    const again = w.join("ada", { content, store });
    await until(() => expect(again.editor.getText()).toContain("offline words"));
    expect(b.editor.getText()).not.toContain("offline words");
    w.back("ada");
    await until(() => expect(b.editor.getText()).toContain("first offline words"));
    expect(b.editor.blocks.list()).toHaveLength(2);
  });

  it("EC-SYN-57 a full storage is told when nobody else has the words: without a server, or with the line down", async () => {
    w = world();
    const store = memoryKeyValue();
    let full = false;
    const small = {
      ...store,
      set: (key: string, value: Parameters<typeof store.set>[1]) =>
        full ? Promise.reject(new Error("quota")) : store.set(key, value),
    };
    const sync = roomSync({ room: "alone", store: small, tabs: false, content });
    const alone = createEditor({ preset: "blocks", sync });
    alone.mount(document.createElement("div"));
    await until(() => expect(alone.getText()).toContain("first"));
    await sync.flush();
    full = true;
    typeAtEnd(alone, " more");
    await until(() => expect(sync.status.getSnapshot()).toBe("error"));
    expect(sync.pending.getSnapshot()).toBeGreaterThan(0);
    expect(sync.keeps?.getSnapshot()).toBe(false);
    await expect(sync.flush()).rejects.toThrow("could not keep");
    full = false;
    typeAtEnd(alone, " words");
    await until(() => expect(sync.status.getSnapshot()).toBe("synced"));
    expect(sync.pending.getSnapshot()).toBe(0);
    alone.destroy();

    // With a server it makes no difference, until the line is down.
    const a = w.join("ada", { content, store: small });
    await until(() => expect(a.sync.status.getSnapshot()).toBe("synced"));
    full = true;
    typeAtEnd(a.editor, " more");
    await until(() => expect(a.sync.keeps?.getSnapshot()).toBe(false));
    await until(() => expect(a.sync.pending.getSnapshot()).toBe(0));
    expect(a.sync.status.getSnapshot()).toBe("synced");
    w.cut("ada");
    await until(() => expect(a.sync.status.getSnapshot()).toBe("error"));
    w.back("ada");
    await until(() => expect(a.sync.status.getSnapshot()).toBe("synced"));
  });

  it("a person who is refused keeps their text and is read-only; a reader watches", async () => {
    w = world();
    const a = w.join("ada", { content });
    await until(() => expect(a.editor.getText()).toContain("first"));
    const refused = w.join("eve", { query: "&refused" });
    await until(() => expect(refused.sync.status.getSnapshot()).toBe("error"));
    expect(refused.editor.mode).toBe("readOnly");
    const watcher = w.join("bob", { query: "&reader" });
    await until(() => expect(watcher.editor.getText()).toContain("first"));
    typeAtEnd(watcher.editor, "x");
    await until(() => expect(watcher.editor.mode).toBe("readOnly"));
    expect(a.editor.getText()).not.toContain("firstx");
    typeAtEnd(a.editor, " more");
    await until(() => expect(w.server.rooms).toEqual(["r"]));
  });

  it("who leaves is gone at once, who loses the line comes back with their caret", async () => {
    w = world();
    const a = w.join("ada", { content });
    const b = w.join("bob");
    const seen = (): string[] => a.sync.presence.users.getSnapshot().map((u) => u.name);
    await until(() => expect(seen()).toEqual(["bob"]));
    w.cut("ada");
    await until(() => expect(seen()).toEqual([]));
    w.back("ada");
    await until(() => expect(seen()).toEqual(["bob"]));
    b.editor.destroy();
    await until(() => expect(seen()).toEqual([]));
  });

  it("EC-SYN-92 who comes back is seen by everybody at once, also when the others saw nothing of the break", async () => {
    w = world();
    const all = ["ada", "bob", "eve"].map((name) => w.join(name, { content }));
    const seen = (): number[] =>
      all.map(({ sync }) => sync.presence.users.getSnapshot().length).sort();
    await until(() => expect(seen()).toEqual([2, 2, 2]));
    for (let i = 0; i < 3; i++) {
      for (const name of ["ada", "bob", "eve"]) w.cut(name);
      await sleep(5);
      for (const name of ["ada", "bob", "eve"]) w.back(name);
      // (Before, they heard of each other with the next sign of life, up to 15 seconds later, and everybody took
      // the first turn to repair what the merge had left.)
      await vi.waitFor(() => expect(seen()).toEqual([2, 2, 2]), { timeout: 1000 });
    }
  });

  it("EC-SYN-95 my undo puts an item back into a list that somebody else joins with another one: it is not lost", async () => {
    for (const first of ["ada", "bob"]) {
      w = world();
      const list = build.doc(
        build.p(build.text("top")),
        build.ul([build.p(build.text("one"))], [build.p(build.text("two"))]),
        build.p(build.text("last words")),
      );
      const [a, b] = ["ada", "bob"].map((name) => w.join(name, { content: list }));
      if (!a || !b) throw new Error("nobody");
      const has = (text: string): void => {
        for (const { editor } of [a, b]) expect(editor.getText()).toContain(text);
      };
      await until(() => has("last words"));
      const put = ({ editor }: typeof a, words: string): void =>
        editor.tiptap.state.doc.descendants((node, pos) => {
          if (node.isTextblock && node.textContent === words) editor.selection.set(pos + 2);
        });
      put(a, "two");
      a.editor.tiptap.commands.liftListItem("listItem");
      await until(() =>
        expect(JSON.stringify(b.editor.getJSON())).toBe(JSON.stringify(a.editor.getJSON())),
      );
      w.cut("ada");
      w.cut("bob");
      a.editor.commands.undo();
      put(b, "top");
      b.editor.commands.toggleBulletList();
      w.back(first);
      await sleep(40);
      w.back("ada");
      w.back("bob");
      await until(() => {
        expect(JSON.stringify(b.editor.getJSON())).toBe(JSON.stringify(a.editor.getJSON()));
        for (const words of ["top", "one", "two", "last words"])
          expect(a.editor.getText().split(words)).toHaveLength(2);
      });
      await w.end();
    }
  });

  it("the last words before everyone leaves are there for who opens it next", async () => {
    const store = memoryRooms();
    store.delay = 15;
    w = world({ store, keepMs: 0 });
    const a = w.join("ada", { content });
    await until(() => expect(a.editor.getText()).toContain("first"));
    typeAtEnd(a.editor, " last");
    await sleep(3);
    a.editor.destroy();
    await sleep(3);
    const b = w.join("bob");
    await until(() => expect(b.editor.getText()).toContain("first last"));
    expect(b.sync.doc).toBeInstanceOf(Y.Doc);
  });
});

describe("EC-SYN-51 · a change that arrives while the last one is just being finished", () => {
  /** One client that speaks the protocol by hand. */
  const talk = (server: ReturnType<typeof createRoomServer>) => {
    const doc = new Y.Doc();
    const echoes: number[] = [];
    const line = server.connect(
      {
        send(message) {
          const r = reader(message);
          if (r.number() === MESSAGE.echo) echoes.push(r.number());
        },
        close: () => undefined,
      },
      "r",
    );
    let made = 0;
    doc.on("update", (update: Uint8Array) => {
      line.receive(encode(MESSAGE.sync, SYNC.update, update));
      line.receive(encode(MESSAGE.echo, ++made));
    });
    return { text: doc.getText("t"), echoes };
  };

  it("is stored and acknowledged like any other, whatever the moment", async () => {
    for (let wait = 0; wait < 8; wait++) {
      const store = memoryRooms();
      const done: (() => void)[] = [];
      const append = store.append.bind(store);
      store.append = async (room, update) => {
        await append(room, update);
        done.shift()?.();
      };
      const server = createRoomServer({ store });
      const { text, echoes } = talk(server);
      await sleep(5);
      done.push(() => {
        let then = Promise.resolve();
        for (let i = 0; i < wait; i++) then = then.then(() => undefined);
        void then.then(() => text.insert(1, "b"));
      });
      text.insert(0, "a");
      await sleep(20);
      expect(echoes, `${wait} steps later`).toEqual([1, 2]);
      expect(store.rooms.get("r")).toHaveLength(2);
      await server.close();
    }
  });

  it("a server that is replaced does not write its older state over what the new one stored", async () => {
    const store = memoryRooms();
    const old = createRoomServer({ store });
    const first = talk(old);
    await sleep(5);
    first.text.insert(0, "old");
    await sleep(5);
    const next = createRoomServer({ store });
    const second = talk(next);
    await sleep(5);
    second.text.insert(0, "new");
    await sleep(5);
    await old.close();
    const doc = new Y.Doc();
    for (const update of store.rooms.get("r") ?? []) Y.applyUpdate(doc, update);
    expect(doc.getText("t").toString()).toContain("new");
    expect(doc.getText("t").toString()).toContain("old");
    await next.close();
  });
});
