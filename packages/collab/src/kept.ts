import { createStore, type Store, type SyncStatus } from "@satrain/core";

/** What a room says about itself, with what this device could not keep taken into account. */
export interface Kept {
  /** `false`: the last write into the storage of this device failed. */
  readonly keeps: Store<boolean>;
  readonly status: Store<SyncStatus>;
  readonly pending: Store<number>;
  /** Told after every write into the storage. */
  wrote(ok: boolean): void;
  destroy(): void;
}

/**
 * "Saved" is true when somebody has it: the server, or this device in a room without one. A storage that is full makes
 * no difference while the server takes everything; without a server, or with the line down, what is written is only in
 * this page, and the page has to say so.
 */
export function keptTruth(
  line: { readonly status: Store<SyncStatus>; readonly pending: Store<number> },
  hasServer: boolean,
): Kept {
  const keeps = createStore(true);
  const status = createStore<SyncStatus>(line.status.getSnapshot());
  const pending = createStore(line.pending.getSnapshot());
  const look = (): void => {
    const [now, open] = [line.status.getSnapshot(), line.pending.getSnapshot()];
    const onlyHere = !keeps.getSnapshot() && (hasServer ? now === "offline" : now === "synced");
    pending.set(onlyHere ? Math.max(1, open) : open);
    status.set(onlyHere ? "error" : now);
  };
  const off = [line.status, line.pending, keeps].map((store) => store.subscribe(look));
  return {
    keeps,
    status,
    pending,
    wrote: (ok) => keeps.set(ok),
    destroy() {
      for (const stop of off) stop();
    },
  };
}
