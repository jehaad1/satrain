import type { DatabaseContent, DatabaseRegistry } from "@satrain/core";
import type { DatabaseAdapter } from "./adapter.ts";
import { type MemoryDatabaseOptions, memoryDatabaseAdapter } from "./memory-adapter.ts";
import { readStored, writeStored } from "./stored.ts";

/** Options of {@link documentDatabaseAdapter}. */
export interface DocumentDatabaseOptions
  extends Pick<MemoryDatabaseOptions, "clock" | "ids" | "locale" | "nameOf" | "user"> {}

/** A {@link DatabaseAdapter} whose databases live in the blocks of one document. */
export interface DocumentDatabaseAdapter extends DatabaseAdapter {
  /** Whether a block of the document, or this session, has this database. */
  readonly has: (databaseId: string) => boolean;
  /** Follow the document (undo, paste, other people) until the returned function is called. */
  readonly connect: () => () => void;
}

/**
 * The store used when `<DatabaseBlocks>` gets no adapter: every database is kept in its own block, so it is saved,
 * shared, copied and exported with the document. Meant for up to some thousand rows edited by one person at a time (of
 * two changes made at the same moment by two people, the later one stays); for more, for permissions per row, or for
 * one database on several pages, give an adapter to your own store ({@link storedDatabases} hands the rows over).
 *
 * @example
 * const adapter = documentDatabaseAdapter(editor.databases, { locale: "en" });
 * const disconnect = adapter.connect();
 * @since 0.1.0
 */
export function documentDatabaseAdapter(
  registry: DatabaseRegistry,
  options: DocumentDatabaseOptions = {},
): DocumentDatabaseAdapter {
  /** What each database looked like in the document when it was last read or written. */
  const seen = new Map<string, DatabaseContent>();
  const waiting = new Set<string>();
  let queued = false;
  let writing = false;
  const memory = memoryDatabaseAdapter({ ...options, onChange: (id) => later(id) });

  /** Every block of a database carries it, so each one can be copied to another document or outlive the others. */
  const write = (): void => {
    queued = false;
    writing = true;
    try {
      for (const id of waiting) {
        const db = memory.snapshot(id);
        const blocks = registry.list().filter((h) => h.attrs().databaseId === id);
        if (!db || blocks.length === 0) continue;
        const data = writeStored(db, seen.get(id));
        seen.set(id, data);
        for (const block of blocks) block.setAttrs({ data });
        waiting.delete(id);
      }
    } finally {
      writing = false;
    }
  };
  function later(id: string): void {
    waiting.add(id);
    if (queued) return;
    queued = true;
    queueMicrotask(write);
  }
  /** Take over what the document says: a database that was opened, pasted, brought back by undo or changed by someone else. */
  const read = (): void => {
    if (writing) return;
    for (const block of registry.list()) {
      const { databaseId: id, data } = block.attrs();
      if (!id) continue;
      if (!data) {
        if (memory.snapshot(id)) later(id);
        continue;
      }
      if (seen.get(id) === data || waiting.has(id)) continue;
      const db = readStored(data);
      if (!db) continue;
      seen.set(id, data);
      memory.put(id, db);
    }
  };
  return {
    ...memory,
    has: (id) => {
      read();
      return memory.snapshot(id) !== null;
    },
    connect: () => {
      read();
      return registry.subscribe(read);
    },
  };
}
