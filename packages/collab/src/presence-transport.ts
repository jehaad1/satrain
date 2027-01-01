import {
  createStore,
  type PresenceAdapter,
  type PresenceUser,
  type StableRange,
  type UserRef,
} from "@satrain/core";
import { colorFor } from "./presence.ts";

/** One participant as stored by a presence backend (a Convex table row, a Redis hash, …). */
export interface PresenceRecord {
  readonly userId: string;
  readonly name: string;
  readonly color?: string;
  readonly avatarUrl?: string;
  readonly selection?: StableRange | null;
  readonly typing?: boolean;
  readonly focusedBlock?: string | null;
  /** Server (or client) time of the last heartbeat, ms. Clocks may differ: what counts is that it changes. */
  readonly updatedAt: number;
}

/** The backend of a polled/subscribed presence channel. */
export interface PresenceTransport {
  /** Upsert my record (the adapter throttles calls). */
  publish(record: PresenceRecord): Promise<void> | void;
  /** Be told of everyone's records whenever they change (a Convex `useQuery` subscription). */
  watch(onPeers: (records: readonly PresenceRecord[]) => void): () => void;
  /** Remove my record (best effort, on destroy). */
  leave?(userId: string): Promise<void> | void;
}

/** Options of {@link transportPresence}. */
export interface TransportPresenceOptions {
  readonly transport: PresenceTransport;
  readonly user: UserRef;
  /** Minimum gap between publishes (default 250 ms: Convex has no caret channel). */
  readonly throttleMs?: number;
  /** Records that have not changed for this long are dropped (default 30 s: a crashed tab must disappear). */
  readonly ttlMs?: number;
  /** Heartbeat so an idle user stays visible (default 10 s; `0` = off). */
  readonly heartbeatMs?: number;
  readonly clock?: () => number;
  readonly timers?: {
    setTimeout(fn: () => void, ms: number): unknown;
    clearTimeout(handle: unknown): void;
    setInterval(fn: () => void, ms: number): unknown;
    clearInterval(handle: unknown): void;
  };
}

/**
 * Presence over any {@link PresenceTransport} (Convex table + subscription). Carets are *approximate* (block id +
 * offset): the same contract as the Yjs adapter, so the UI layer is shared. Outbound updates are throttled
 * (trailing edge: the latest state always arrives), inbound records are deduplicated per user and expire.
 */
export function transportPresence(options: TransportPresenceOptions): PresenceAdapter {
  const clock = options.clock ?? Date.now;
  const throttle = options.throttleMs ?? 250;
  const ttl = options.ttlMs ?? 30_000;
  const timers = options.timers ?? {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (h) => clearTimeout(h as ReturnType<typeof setTimeout>), // as-ok: opaque handle round-trip
    setInterval: (fn, ms) => setInterval(fn, ms),
    clearInterval: (h) => clearInterval(h as ReturnType<typeof setInterval>), // as-ok: opaque handle round-trip
  };
  const store = createStore<readonly PresenceUser[]>([]);
  let local: Pick<PresenceRecord, "selection" | "typing" | "focusedBlock"> = {};
  let lastSent = Number.NEGATIVE_INFINITY;
  let trailing: unknown = null;
  let records: readonly PresenceRecord[] = [];
  let destroyed = false;
  /**
   * When each record was first seen, on this machine's clock. The time in a record comes from another clock, which may
   * be minutes off: only a change of it says that somebody is there.
   */
  let seen = new Map<string, number>();
  const watchClock = (next: readonly PresenceRecord[]): void => {
    const now = clock();
    const known = new Set(records.map((r) => r.userId));
    const at = new Map<string, number>();
    for (const r of next) {
      const key = `${r.updatedAt}:${r.userId}`;
      // Somebody new with an old time: left behind by a crash, or here with a slow clock. The next heartbeat tells.
      const fresh = known.has(r.userId) || now - r.updatedAt <= ttl;
      // A little ahead of this clock is taken at its word; far ahead it would never leave.
      const near = r.updatedAt > now && r.updatedAt - now <= ttl;
      at.set(key, seen.get(key) ?? (near ? r.updatedAt : fresh ? now : Number.NEGATIVE_INFINITY));
    }
    seen = at;
    records = next;
  };

  const record = (): PresenceRecord => ({
    userId: options.user.id,
    name: options.user.name,
    color: options.user.color ?? colorFor(options.user.id),
    ...(options.user.avatarUrl ? { avatarUrl: options.user.avatarUrl } : {}),
    ...local,
    updatedAt: clock(),
  });
  const send = (): void => {
    trailing = null;
    if (destroyed) return;
    lastSent = clock();
    void Promise.resolve(options.transport.publish(record())).catch(() => undefined);
  };

  const compute = (): void => {
    const now = clock();
    const byId = new Map<string, PresenceUser>();
    for (const r of records) {
      const since = seen.get(`${r.updatedAt}:${r.userId}`) ?? now;
      if (r.userId === options.user.id || now - since > ttl) continue;
      const user: PresenceUser = {
        id: r.userId,
        name: r.name,
        color: r.color ?? colorFor(r.userId),
        ...(r.avatarUrl ? { avatarUrl: r.avatarUrl } : {}),
        ...(r.selection !== undefined ? { selection: r.selection } : {}),
        ...(r.typing !== undefined ? { typing: r.typing } : {}),
        ...(r.focusedBlock !== undefined ? { focusedBlock: r.focusedBlock } : {}),
      };
      const prev = byId.get(r.userId);
      if (!prev || (!prev.selection && user.selection)) byId.set(r.userId, user);
    }
    const next = [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
    const prev = store.getSnapshot();
    if (
      prev.length !== next.length ||
      prev.some((p, i) => JSON.stringify(p) !== JSON.stringify(next[i]))
    )
      store.set(next);
  };

  const stopWatching = options.transport.watch((next) => {
    watchClock(next);
    compute();
  });
  const sweep = timers.setInterval(compute, Math.max(1000, Math.floor(ttl / 3)));
  const beat =
    (options.heartbeatMs ?? 10_000) > 0
      ? timers.setInterval(send, options.heartbeatMs ?? 10_000)
      : null;
  send();

  return {
    users: store,
    setLocal(state) {
      local = { ...local, ...state };
      if (destroyed) return;
      const wait = lastSent + throttle - clock();
      if (wait <= 0) send();
      else if (trailing === null) trailing = timers.setTimeout(send, wait);
    },
    destroy() {
      destroyed = true;
      stopWatching();
      timers.clearInterval(sweep);
      if (beat !== null) timers.clearInterval(beat);
      if (trailing !== null) timers.clearTimeout(trailing);
      void Promise.resolve(options.transport.leave?.(options.user.id)).catch(() => undefined);
    },
  };
}
