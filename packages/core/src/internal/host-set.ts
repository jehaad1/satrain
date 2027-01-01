/** What is mounted right now (islands, database blocks): a list the UI layer follows. */
export interface HostSet<H extends { readonly id: string }> {
  list(): readonly H[];
  get(id: string): H | null;
  subscribe(cb: () => void): () => void;
  register(host: H): () => void;
  /** Tell everybody who follows that something about a host changed. */
  touch(): void;
}

/** A new, empty {@link HostSet}. `list()` is the same array until something changes, as React's stores need it. */
export function createHostSet<H extends { readonly id: string }>(): HostSet<H> {
  const hosts = new Map<string, H>();
  const subscribers = new Set<() => void>();
  let snapshot: readonly H[] = [];
  const touch = (): void => {
    snapshot = [...hosts.values()];
    for (const cb of [...subscribers]) cb();
  };
  return {
    list: () => snapshot,
    get: (id) => hosts.get(id) ?? null,
    subscribe(cb) {
      subscribers.add(cb);
      return () => subscribers.delete(cb);
    },
    register(host) {
      hosts.set(host.id, host);
      touch();
      return () => {
        if (hosts.get(host.id) === host) hosts.delete(host.id);
        touch();
      };
    },
    touch,
  };
}
