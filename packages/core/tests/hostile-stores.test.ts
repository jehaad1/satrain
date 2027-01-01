import { afterEach, describe, expect, it, vi } from "vitest";
import {
  build,
  chunkedDocumentStore,
  createJournal,
  type DocumentStore,
  diffDocs,
  type JSONObject,
  type JSONValue,
  mergeDocuments,
} from "../src/index.ts";
import { hashString } from "../src/stores/hash.ts";
import {
  composeDocumentStores,
  createStoreRegistry,
  encrypted,
  type KeyValueStore,
  memoryDocumentStore,
  memoryKeyValue,
  mirrorStores,
  type StorageLike,
  webStorageKeyValue,
} from "../src/stores/index.ts";

const broken = async (): Promise<never> => {
  throw new Error("disk I/O error");
};
const save = { baseVersion: null, saveId: "s1" };
const DOC = { type: "doc", content: [] };

afterEach(() => vi.restoreAllMocks());

/** Web Storage that has no room for anything new after `full()`. */
function storage(): StorageLike & { full(yes: boolean): void } {
  const map = new Map<string, string>();
  let isFull = false;
  return {
    full: (yes) => {
      isFull = yes;
    },
    get length() {
      return map.size;
    },
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      if (isFull) throw new Error("QuotaExceededError");
      map.set(k, v);
    },
    removeItem: (k) => void map.delete(k),
    key: (i) => [...map.keys()][i] ?? null,
  };
}

describe("EC-SEC-20 · a store that is full or broken", () => {
  it("web storage gives back what was written last, not what was there before it was full", async () => {
    const disk = storage();
    const kv = webStorageKeyValue(disk);
    await kv.set("draft", "old");
    disk.full(true);
    await kv.set("draft", "new");
    expect(await kv.get("draft")).toBe("new");
    disk.full(false);
    await kv.set("draft", "newest");
    expect(await kv.get("draft")).toBe("newest");
    expect(await webStorageKeyValue(disk).get("draft")).toBe("newest");
    await kv.delete("draft");
    expect(await kv.get("draft")).toBeNull();
  });

  it("logging out clears every store, also when one of them cannot be cleared", async () => {
    const drafts = memoryKeyValue();
    const journal = memoryKeyValue();
    await drafts.set("a", 1);
    await journal.set("b", 1);
    const stores = createStoreRegistry({
      prefs: { ...memoryKeyValue(), clear: broken },
      drafts,
      journal,
    });
    await expect(stores.clear()).rejects.toThrow("disk I/O error"); // the host has to know
    expect(await drafts.get("a")).toBeNull();
    expect(await journal.get("b")).toBeNull();
  });

  it("the encrypted store keeps documents of any size, and takes what it did not write as absent", async () => {
    const key = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, [
      "encrypt",
      "decrypt",
    ]);
    const inner = memoryKeyValue();
    const store = encrypted(inner, async () => key);
    const large = "ا".repeat(400_000);
    await store.set("doc", large);
    expect((await store.get("doc")) === large).toBe(true);
    await inner.set("plain", { v: 1 });
    expect(await store.get("plain")).toBeNull();
  });

  it("a cache that is broken is passed by: the document is loaded and the save counts", async () => {
    const remote = memoryDocumentStore();
    const cache: DocumentStore = { load: broken, save: broken };
    const store = composeDocumentStores({ read: [remote], write: remote, cache });
    expect(await store.save("d", DOC, save)).toMatchObject({ ok: true });
    expect((await store.load("d"))?.json).toEqual(DOC);

    const told = vi.fn();
    const mirror = mirrorStores(memoryDocumentStore(), cache, told);
    expect(await mirror.save("d", DOC, save)).toMatchObject({ ok: true });
    expect(told).toHaveBeenCalledTimes(1);
  });

  it("a damaged journal record neither holds up the start nor ends the journal", async () => {
    const frame = (record: Record<string, JSONValue>, json: JSONValue): JSONValue => {
      const body = JSON.stringify(json);
      return {
        v: 2,
        at: Date.now(),
        baseVersion: null,
        ...record,
        body,
        len: body.length,
        check: hashString(body),
      };
    };
    const base = build.doc(build.p({ id: "p1" }, build.text("kept")));
    const start = async (records: Record<string, JSONValue>) => {
      const store = memoryKeyValue();
      for (const [k, v] of Object.entries(records)) await store.set(k, v);
      const get = vi.fn((key: string) => store.get(key)) as KeyValueStore["get"];
      const journal = createJournal({ store: { ...store, get }, docId: "d" });
      return { journal, get, latest: await journal.latest() };
    };
    const many = await start({ "journalx:d:b:0": frame({ k: "b", seq: 0, base: 200_000 }, base) });
    expect(vi.mocked(many.get).mock.calls.length).toBeLessThan(50_000);

    const odd = await start({
      "journalx:d:b:0": frame({ k: "b", seq: 0, base: 100 }, base),
      "journalx:d:d:0": frame({ k: "d", seq: 1, base: 0 }, 1),
    });
    expect(odd.latest?.json).toEqual(base);
    expect(await odd.journal.write(DOC)).toMatchObject({ ok: true });
  });
});

describe("EC-SEC-21 · a stored document that somebody else made", () => {
  it("a pointer to more chunks than a document can have is refused before anything is fetched", async () => {
    const load = vi.fn(async (id: string) =>
      id === "d"
        ? {
            json: {
              $satrainChunked: 1,
              saveId: "s",
              count: 300_000,
              chars: 10,
              hash: "x",
              docHash: "x",
            } as JSONObject,
            version: "1",
            savedAt: 0,
          }
        : null,
    );
    const store = chunkedDocumentStore({ ...memoryDocumentStore(), load });
    await expect(store.load("d")).rejects.toMatchObject({ code: "E_SAVE_MISMATCH" });
    expect(load.mock.calls.length).toBe(1);
  });

  it("a name that every object has is not merged into the attributes", () => {
    const block = (attrs: string): JSONObject =>
      JSON.parse(`{"type":"doc","content":[{"type":"paragraph","attrs":{"id":"a"${attrs}}}]}`);
    const { json } = mergeDocuments(
      block(""),
      block(',"indent":1'),
      block(',"__proto__":{"locked":true}'),
    );
    const [merged] = json["content"] as JSONObject[];
    expect(merged?.["attrs"]).not.toHaveProperty("locked");
  });

  it("merging and comparing long documents ends soon", () => {
    const page = (ids: number[], words = ""): JSONObject => ({
      type: "doc",
      content: ids.map((n) => ({
        type: "paragraph",
        attrs: { id: `b${n}` },
        content: [{ type: "text", text: `${n}${words}` }],
      })),
    });
    const ids = Array.from({ length: 30_000 }, (_, n) => n);
    let start = performance.now();
    const theirs = page([...ids].reverse());
    expect(mergeDocuments(page(ids), page([...ids, 30_001]), theirs).conflicts).toHaveLength(0);
    expect(performance.now() - start).toBeLessThan(3000);

    const text = (word: string): string => ` ${word}`.repeat(700);
    const few = ids.slice(0, 1000);
    start = performance.now();
    const changes = diffDocs(page(few, text("one")), page(few, text("two")));
    expect(changes).toHaveLength(1000);
    expect(performance.now() - start).toBeLessThan(5000);
  }, 120_000);
});
