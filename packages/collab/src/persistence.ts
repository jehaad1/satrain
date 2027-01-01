import type { KeyValueStore } from "@satrain/core";
import * as Y from "yjs";

/** What {@link yjsStorePersistence} returns for a document. */
export interface YjsPersistence {
  /** Resolves once the stored state was applied (seed/sync only after this, or a reload duplicates the seed). */
  readonly whenLoaded: Promise<void>;
  /** Resolves when every pending update reached the store. */
  flush(): Promise<void>;
  destroy(): void;
}

/** Options of {@link yjsStorePersistence}. */
export interface YjsStorePersistenceOptions {
  /** Merge the update log into one snapshot after this many updates (default 50). */
  readonly compactAfter?: number;
  /** Storage or corrupt-entry problems (never thrown into the editor). */
  readonly onError?: (error: unknown) => void;
  /** Told after every write: did the store take it? */
  readonly onWrite?: (ok: boolean) => void;
  /** After a write that failed, try again after so many ms, also when nobody writes. Default 5000. */
  readonly retryMs?: number;
}

/** A name for one writer (a tab): two of them never write to the same entry. */
const writerName = (doc: Y.Doc): string => doc.clientID.toString(36);

const ORIGIN = "satrain:persistence";
const PAD = 10;

const toBase64 = (bytes: Uint8Array): string => {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};
const fromBase64 = (text: string): Uint8Array =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

/**
 * Offline persistence for a Yjs document in any {@link KeyValueStore} (IndexedDB, web storage, memory), the
 * y-indexeddb idea without the dependency: every update is appended to a log, the log is compacted into a snapshot
 * every `compactAfter` updates, a reload applies snapshots and log. Updates that came *from* the store are never
 * written back. Several tabs may share the store: each writes entries of its own, and one removes only what its own
 * snapshot contains (EC-SYN-41). After a write that failed (a full store) the next one holds the whole document.
 * Pass it as `yjsSync({ persistence })`; the adapter waits for `whenLoaded` before seeding a new document.
 *
 * @example
 * yjsSync({ doc, provider, persistence: yjsStorePersistence(indexedDbKeyValue({ name: "satrain" }), `doc:${id}`) });
 * @since 0.1.0
 */
export function yjsStorePersistence(
  store: KeyValueStore,
  key: string,
  options: YjsStorePersistenceOptions = {},
): (doc: Y.Doc) => YjsPersistence {
  const compactAfter = Math.max(2, options.compactAfter ?? 50);
  const report = (error: unknown): void => options.onError?.(error);
  return (doc) => {
    const writer = writerName(doc);
    const logPrefix = `${key}:u:`;
    const basePrefix = `${key}:base`;
    /** Entries whose content this document has: a snapshot of it may replace them. */
    const held = new Set<string>();
    let seq = 0;
    let logged = 0;
    let destroyed = false;
    /** The last write failed: what it held is only in memory, so the next write is a whole snapshot. */
    let behind = false;
    let again: ReturnType<typeof setTimeout> | undefined;
    let chain: Promise<void> = Promise.resolve();
    const enqueue = (fn: () => Promise<void>): Promise<void> => {
      chain = chain
        .then(fn)
        .then(() => options.onWrite?.(true))
        .catch((error: unknown) => {
          behind = true;
          options.onWrite?.(false);
          report(error);
          clearTimeout(again);
          if (!destroyed) again = setTimeout(() => void enqueue(compact), options.retryMs ?? 5000);
        });
      return chain;
    };

    const names = async (): Promise<readonly string[]> => [
      ...((await store.list?.(basePrefix)) ?? [basePrefix]),
      ...((await store.list?.(logPrefix)) ?? []),
    ];
    const read = async (name: string): Promise<boolean> => {
      const raw = await store.get<string>(name);
      if (typeof raw !== "string") return false; // another tab has just compacted it away
      try {
        Y.applyUpdate(doc, fromBase64(raw), ORIGIN);
      } catch (error) {
        report(error); // one corrupt entry never loses the others
      }
      held.add(name);
      return true;
    };
    const load = async (): Promise<void> => {
      try {
        // Another tab may replace entries by a snapshot meanwhile. It writes that first, so a new look finds it.
        for (let look = 0; look < 5; look++) {
          let gone = false;
          for (const name of await names())
            if (!held.has(name) && !(await read(name)) && name !== basePrefix) gone = true;
          if (!gone) break;
        }
        logged = [...held].filter((name) => name.startsWith(logPrefix)).length;
      } catch (error) {
        report(error);
      }
    };
    const whenLoaded = load();

    const compact = async (): Promise<void> => {
      // Never written twice: another tab may hold, and remove, the snapshot it has read, not a later one.
      const base = `${basePrefix}:${writer}-${++seq}`;
      const before = [...held];
      await store.set(base, toBase64(Y.encodeStateAsUpdate(doc)));
      held.add(base);
      logged = 0;
      behind = false;
      for (const name of before) {
        await store.delete(name);
        held.delete(name);
      }
    };

    const onUpdate = (update: Uint8Array, origin: unknown): void => {
      if (origin === ORIGIN || destroyed) return;
      void enqueue(async () => {
        await whenLoaded;
        // Without a list a log could not be read back: one entry holds everything.
        if (behind || !store.list) return compact();
        const name = `${logPrefix}${String(++seq).padStart(PAD, "0")}-${writer}`;
        await store.set(name, toBase64(update));
        held.add(name);
        if (++logged >= compactAfter) await compact();
      });
    };
    doc.on("update", onUpdate);

    return {
      whenLoaded,
      flush: () => chain,
      destroy() {
        destroyed = true;
        clearTimeout(again);
        doc.off("update", onUpdate);
      },
    };
  };
}
