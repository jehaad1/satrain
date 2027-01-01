type Ask = (
  databaseId: string,
  rowIds: readonly string[],
) => Promise<Readonly<Record<string, string>>>;

/** The names of linked rows, by database and row. */
export interface Titles {
  /** The name of a row (`null` until it is known, or when the row is gone). */
  readonly titleOf: (databaseId: string, rowId: string) => string | null;
  /** Something shows these rows, until the returned function is called. What is not known yet is asked for. */
  readonly request: (databaseId: string, rowIds: readonly string[]) => () => void;
  /** Take over names that somebody has read already. */
  readonly remember: (
    databaseId: string,
    names: readonly { readonly id: string; readonly title: string }[],
  ) => void;
  /** The rows may have other names now: ask again for those that are shown. The old names stay until then. */
  readonly refresh: () => void;
}

/**
 * Keeps the names of linked rows. Everything that is asked for in one moment goes out in one question per database, and
 * a question that failed is asked again the next time.
 */
export function createTitles(ask: Ask | undefined, onChange: () => void): Titles {
  const known = new Map<string, Map<string, string>>();
  const shown = new Map<string, Map<string, number>>();
  /** The last question a row was part of: an older answer that comes later is not news. */
  const asked = new Map<string, Map<string, number>>();
  const waiting = new Map<string, Set<string>>();
  let question = 0;
  const of = <T>(from: Map<string, Map<string, T>>, databaseId: string): Map<string, T> => {
    const map = from.get(databaseId) ?? new Map<string, T>();
    from.set(databaseId, map);
    return map;
  };
  const learn = (databaseId: string, id: string, title: string | undefined): boolean => {
    const names = of(known, databaseId);
    if (names.get(id) === title) return false;
    if (title === undefined) names.delete(id);
    else names.set(id, title);
    return true;
  };
  const send = async (databaseId: string, ids: readonly string[]): Promise<void> => {
    if (!ask) return;
    const mine = ++question;
    const last = of(asked, databaseId);
    for (const id of ids) last.set(id, mine);
    try {
      const found = await ask(databaseId, ids);
      const news = ids.filter((id) => last.get(id) === mine && learn(databaseId, id, found[id]));
      if (news.length > 0) onChange();
    } catch {
      for (const id of ids) if (last.get(id) === mine) last.delete(id);
    }
  };
  const want = (databaseId: string, id: string): void => {
    if (waiting.size === 0)
      queueMicrotask(() => {
        const now = [...waiting];
        waiting.clear();
        for (const [db, ids] of now) void send(db, [...ids]);
      });
    const ids = waiting.get(databaseId) ?? new Set();
    waiting.set(databaseId, ids.add(id));
  };
  return {
    titleOf: (databaseId, rowId) => known.get(databaseId)?.get(rowId) ?? null,
    request(databaseId, rowIds) {
      const counts = of(shown, databaseId);
      for (const id of rowIds) {
        counts.set(id, (counts.get(id) ?? 0) + 1);
        if (!of(asked, databaseId).has(id)) want(databaseId, id);
      }
      return () => {
        for (const id of rowIds) {
          const left = (counts.get(id) ?? 1) - 1;
          if (left > 0) counts.set(id, left);
          else counts.delete(id);
        }
      };
    },
    remember(databaseId, names) {
      const last = of(asked, databaseId);
      let news = false;
      for (const { id, title } of names) {
        last.set(id, ++question);
        news = learn(databaseId, id, title) || news;
      }
      if (news) onChange();
    },
    refresh() {
      for (const last of asked.values()) last.clear(); // what is not shown now is asked for when it is shown again
      for (const [databaseId, counts] of shown)
        for (const id of counts.keys()) want(databaseId, id);
    },
  };
}
