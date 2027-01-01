// @vitest-environment jsdom
import { build, createEditor, memoryKeyValue } from "@satrain/core";
import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { yjsStorePersistence, yjsSync } from "../src/index.ts";

const text = (doc: Y.Doc): string => doc.getText("t").toString();
const open = (store: ReturnType<typeof memoryKeyValue>, key = "d", compactAfter?: number) => {
  const doc = new Y.Doc();
  const handle = yjsStorePersistence(store, key, compactAfter ? { compactAfter } : {})(doc);
  return { doc, handle };
};

describe("EC-SYN-15 · offline persistence (EC-SYN-04: edits made offline survive a reload) of a Yjs document in a KeyValueStore", () => {
  it("a reload restores everything written before it, in order", async () => {
    const store = memoryKeyValue();
    const a = open(store);
    await a.handle.whenLoaded;
    a.doc.getText("t").insert(0, "hello");
    a.doc.getText("t").insert(5, " world");
    await a.handle.flush();
    a.handle.destroy();

    const b = open(store);
    await b.handle.whenLoaded;
    expect(text(b.doc)).toBe("hello world");
  });

  it("compacts the log into a base snapshot and still restores exactly", async () => {
    const store = memoryKeyValue();
    const a = open(store, "d", 5);
    await a.handle.whenLoaded;
    for (let i = 0; i < 23; i++) a.doc.getText("t").insert(i, String.fromCharCode(97 + (i % 26)));
    await a.handle.flush();
    const keys = (await store.list?.("d:")) ?? [];
    expect(keys.filter((k) => k.startsWith("d:base")).length).toBe(1);
    expect(keys.filter((k) => k.startsWith("d:u:")).length).toBeLessThan(5);
    const b = open(store, "d", 5);
    await b.handle.whenLoaded;
    expect(text(b.doc)).toBe(text(a.doc));
  });

  it("never writes back what it loaded, and continues the sequence after a reload", async () => {
    const store = memoryKeyValue();
    const a = open(store);
    await a.handle.whenLoaded;
    a.doc.getText("t").insert(0, "one");
    await a.handle.flush();
    const before = (await store.list?.("d:")) ?? [];
    const b = open(store);
    await b.handle.whenLoaded;
    await b.handle.flush();
    expect((await store.list?.("d:")) ?? []).toEqual(before);
    b.doc.getText("t").insert(3, "two");
    await b.handle.flush();
    const after = (await store.list?.("d:")) ?? [];
    expect(after.length).toBe(before.length + 1);
    expect(new Set(after).size).toBe(after.length);
    const c = open(store);
    await c.handle.whenLoaded;
    expect(text(c.doc)).toBe("onetwo");
  });

  it("a corrupt entry is reported and skipped; the rest still loads; an unavailable store never throws", async () => {
    const store = memoryKeyValue();
    const a = open(store);
    await a.handle.whenLoaded;
    a.doc.getText("t").insert(0, "kept");
    await a.handle.flush();
    await store.set("d:u:0000000099", "!!not-base64!!");
    const errors: unknown[] = [];
    const doc = new Y.Doc();
    const handle = yjsStorePersistence(store, "d", { onError: (e) => errors.push(e) })(doc);
    await handle.whenLoaded;
    expect(text(doc)).toBe("kept");
    expect(errors.length).toBeGreaterThan(0);

    const broken = { ...memoryKeyValue(), set: () => Promise.reject(new Error("quota")) };
    const seen: unknown[] = [];
    const d2 = new Y.Doc();
    const h2 = yjsStorePersistence(broken as never, "x", { onError: (e) => seen.push(e) })(d2);
    await h2.whenLoaded;
    d2.getText("t").insert(0, "still editable");
    await h2.flush();
    expect(text(d2)).toBe("still editable");
    expect(seen.length).toBeGreaterThan(0);
  });

  it("an offline-restored creator does not seed a second copy of the document", async () => {
    const store = memoryKeyValue();
    const seed = { creator: true, content: () => build.doc(build.p(build.text("seed"))) };
    const run = async (): Promise<string> => {
      const doc = new Y.Doc();
      const sync = yjsSync({ doc, seed, persistence: yjsStorePersistence(store, "doc") });
      const editor = createEditor({ preset: "blocks", sync });
      const el = document.createElement("div");
      document.body.append(el);
      editor.mount(el);
      await new Promise((r) => setTimeout(r, 60));
      const out = editor.getText();
      editor.destroy();
      return out;
    };
    expect(await run()).toBe("seed");
    expect(await run()).toBe("seed"); // a reload: one copy, not "seed\n\nseed"
    expect(await run()).toBe("seed");
  });
});

describe("EC-SYN-41 · one document, two tabs, one store", () => {
  it("both tabs' offline edits survive a reload, through any order of writes and compaction", async () => {
    for (let round = 0; round < 40; round++) {
      const store = memoryKeyValue();
      const [a, b] = [open(store, "d", 3), open(store, "d", 3)];
      await Promise.all([a.handle.whenLoaded, b.handle.whenLoaded]);
      const counts = [round % 7, (round * 3) % 8];
      for (let i = 0; i < 8; i++) {
        if (i < (counts[0] ?? 0)) a.doc.getArray("a").push([i]);
        if (i < (counts[1] ?? 0)) b.doc.getArray("b").push([i]);
        if (i % 3 === round % 3) await Promise.resolve();
      }
      const late = open(store, "d", 3); // a third tab opens in the middle
      await Promise.all([a.handle.flush(), b.handle.flush(), late.handle.whenLoaded]);
      const c = open(store, "d", 3);
      await c.handle.whenLoaded;
      expect([c.doc.getArray("a").length, c.doc.getArray("b").length]).toEqual(counts);
    }
  });

  it("a snapshot another tab wrote again after this one read it is not removed", async () => {
    const store = memoryKeyValue();
    const b = open(store, "d", 2);
    await b.handle.whenLoaded;
    b.doc.getArray("b").push([1]);
    b.doc.getArray("b").push([2]);
    await b.handle.flush();
    const a = open(store, "d", 2);
    await a.handle.whenLoaded;
    b.doc.getArray("b").push([3]);
    b.doc.getArray("b").push([4]);
    await b.handle.flush();
    a.doc.getArray("a").push([1]);
    a.doc.getArray("a").push([2]);
    await a.handle.flush();
    const c = open(store, "d", 2);
    await c.handle.whenLoaded;
    expect(c.doc.getArray("b").length).toBe(4);
  });

  it("a full store recovers: the next write that fits holds everything", async () => {
    const inner = memoryKeyValue();
    let full = false;
    const store = {
      ...inner,
      set: (k: string, v: never) => (full ? Promise.reject(new Error("quota")) : inner.set(k, v)),
    };
    const errors: unknown[] = [];
    const doc = new Y.Doc();
    const handle = yjsStorePersistence(store, "d", { onError: (e) => errors.push(e) })(doc);
    await handle.whenLoaded;
    full = true;
    doc.getText("t").insert(0, "lost? ");
    await handle.flush();
    expect(errors).toHaveLength(1);
    full = false;
    doc.getText("t").insert(6, "no");
    await handle.flush();
    const again = open(store as never);
    await again.handle.whenLoaded;
    expect(text(again.doc)).toBe("lost? no");
  });

  it("a store that had no room is asked again by itself, and tells when it took everything", async () => {
    const inner = memoryKeyValue();
    let full = true;
    const store = {
      ...inner,
      set: (k: string, v: never) => (full ? Promise.reject(new Error("quota")) : inner.set(k, v)),
    };
    const told: boolean[] = [];
    const doc = new Y.Doc();
    const handle = yjsStorePersistence(store, "d", {
      onWrite: (ok) => told.push(ok),
      retryMs: 10,
    })(doc);
    await handle.whenLoaded;
    doc.getText("t").insert(0, "kept");
    await vi.waitFor(() => expect(told.length).toBeGreaterThan(1));
    expect(told).not.toContain(true);
    full = false;
    await vi.waitFor(() => expect(told.at(-1)).toBe(true));
    handle.destroy();
    const again = open(store as never);
    await again.handle.whenLoaded;
    expect(text(again.doc)).toBe("kept");
  });
});
