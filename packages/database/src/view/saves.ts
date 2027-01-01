import { createStore, type Store } from "@satrain/core";
import type { DatabaseAdapter, RowPosition } from "../adapter.ts";
import type { CellValue, Row, View } from "../model.ts";
import type { DatabaseHistory } from "../undo.ts";

type Patch = Readonly<Record<string, CellValue>>;

/** How long a saved value may wait for the store to show it (ms). */
const SETTLE = 2000;

/** Something the person did that the store has not confirmed, or has refused. */
interface Change {
  run: () => Promise<unknown>;
  state: "saving" | "failed" | "saved";
  /** What is shown meanwhile: cells by row, places by row, rows that are gone, or a view. */
  readonly cells: Map<string, Patch>;
  readonly places: Map<string, RowPosition>;
  readonly gone: Set<string>;
  readonly view: View | null;
  /** What the store showed when it said "saved": anything newer than that speaks for itself. */
  seen: { readonly rows: readonly Row[] | null; readonly view: View | null } | null;
}

const newChange = (run: () => Promise<unknown>, view: View | null = null): Change => ({
  run,
  state: "saving",
  cells: new Map(),
  places: new Map(),
  gone: new Set(),
  view,
  seen: null,
});
const showsNothing = (c: Change): boolean =>
  c.cells.size === 0 && c.places.size === 0 && c.gone.size === 0 && c.view === null;

/** The rows with one of them somewhere else; a neighbor that is not among them leaves it where it is. */
function placed(rows: readonly Row[], id: string, at: RowPosition): readonly Row[] {
  const row = rows.find((r) => r.id === id);
  if (!row) return rows;
  const others = rows.filter((r) => r !== row);
  const next = at.before ?? at.after;
  const near = next === undefined ? others.length : others.findIndex((r) => r.id === next);
  if (near < 0) return rows;
  const to = at.before === undefined && at.after !== undefined ? near + 1 : near;
  return [...others.slice(0, to), row, ...others.slice(to)];
}

/** The store refused a change. It has been told to the person already, so nobody else has to. */
export class NotSaved extends Error {
  constructor(cause: unknown) {
    super("The change was not saved.", { cause });
    this.name = "NotSaved";
  }
}

/** Finish a view action after its success handlers. The failed-change notice already covers a refused save. */
export function saveInView(action: Promise<unknown>): void {
  void action.catch((error: unknown) => {
    if (!(error instanceof NotSaved)) throw error;
  });
}

type Optional =
  | "createDatabase"
  | "duplicateDatabase"
  | "restoreRows"
  | "titles"
  | "databases"
  | "failed";
/** A method the store may not have, bound to it (a store can be a class). */
const optional = <K extends Optional>(store: DatabaseAdapter, key: K): Pick<DatabaseAdapter, K> => {
  const method = store[key];
  // as-ok: the same method of the same store, or no key at all when it has none
  return (method ? { [key]: method.bind(store) } : {}) as Pick<DatabaseAdapter, K>;
};

/** Saved, and the store has shown nothing newer than what it had then. */
const isUnseen = (c: Change, rows: readonly Row[] | null): boolean =>
  c.state === "saved" && c.seen?.rows === rows;

/** What {@link createSaves} returns. */
export interface Saves {
  /** The adapter and the undo history to use for every change: they show it at once and keep it when it fails. */
  readonly adapter: DatabaseAdapter;
  readonly history: DatabaseHistory;
  /** Goes up whenever what is shown may differ. */
  readonly version: Store<number>;
  readonly failed: () => number;
  /** Save again what was not saved, in the order it was made. */
  readonly retry: () => Promise<void>;
  /** Give up what was not saved: the store's own values are shown again. */
  readonly discard: () => void;
  /** A drop: a new value and a new place in one step, both shown at once. */
  readonly place: (
    row: Row,
    patch: Patch | null,
    at: RowPosition | null,
    previous: RowPosition,
  ) => Promise<void>;
  readonly rows: (stored: readonly Row[]) => readonly Row[];
  readonly view: (stored: View) => View;
}

/**
 * Nothing a person typed is lost and nothing jumps back while a store is slow or away: a change is shown from the moment
 * it is made, and one that fails stays on the screen until it is saved or given up.
 */
export function createSaves(store: DatabaseAdapter, history: DatabaseHistory): Saves {
  let changes: Change[] = [];
  let batch: Change | null = null;
  let lastRows: readonly Row[] | null = null;
  const lastViews = new Map<string, View>();
  const version = createStore(0);
  const redraw = (): void => version.set(version.getSnapshot() + 1);
  const drop = (change: Change): void => {
    changes = changes.filter((c) => c !== change);
    redraw();
  };

  /** A newer value or place makes an older one that failed pointless. */
  const supersede = (rowId: string, patch: Patch, place: boolean): void => {
    for (const c of changes) {
      if (c.state !== "failed") continue;
      const old = c.cells.get(rowId);
      const left = Object.entries(old ?? {}).filter(([k]) => !(k in patch));
      if (old && left.length > 0) c.cells.set(rowId, Object.fromEntries(left));
      else if (old) c.cells.delete(rowId);
      else if (!place || !c.places.delete(rowId)) continue;
      if (showsNothing(c)) drop(c);
    }
  };

  const attempt = async <T>(change: Change, run: () => Promise<T>): Promise<T> => {
    change.state = "saving";
    if (!changes.includes(change)) changes = [...changes, change];
    redraw();
    try {
      const result = await run();
      change.state = "saved";
      change.seen = {
        rows: lastRows,
        view: change.view ? (lastViews.get(change.view.id) ?? null) : null,
      };
      if (showsNothing(change)) drop(change);
      else setTimeout(() => drop(change), SETTLE);
      return result;
    } catch (error) {
      change.state = "failed";
      redraw();
      throw error instanceof NotSaved ? error : new NotSaved(error);
    }
  };
  const save = <T>(run: () => Promise<T>, view: View | null = null): Promise<T> =>
    batch ? run() : attempt(newChange(run, view), run);

  /**
   * The row as the store has it or will have it, for the undo step: what is shown may hold values that were refused, and
   * an undo must not bring those back.
   */
  let index: { readonly rows: readonly Row[]; readonly byId: ReadonlyMap<string, Row> } | null =
    null;
  const base = (row: Row): Row => {
    if (!lastRows) return row;
    if (index?.rows !== lastRows)
      index = { rows: lastRows, byId: new Map(lastRows.map((r) => [r.id, r])) };
    const stored = index.byId.get(row.id);
    if (!stored) return row;
    const coming = changes
      .filter((c) => c !== batch && (c.state === "saving" || isUnseen(c, lastRows)))
      .map((c) => c.cells.get(row.id));
    return { ...stored, values: Object.assign({}, stored.values, ...coming) };
  };

  /** What a change does to a row, one after the other; read again when it is tried again, a part may be newer by then. */
  const apply = async (change: Change, row: Row, previous: RowPosition): Promise<void> => {
    const patch = change.cells.get(row.id);
    const at = change.places.get(row.id);
    if (patch) await history.updateRow(row, patch);
    if (at) await history.moveRow(row, at, previous);
  };
  const place: Saves["place"] = (row, patch, at, previous) => {
    supersede(row.id, patch ?? {}, at !== null);
    const before = base(row);
    const change = newChange(() => history.batch(() => apply(change, before, previous)));
    if (patch) change.cells.set(row.id, patch);
    if (at) change.places.set(row.id, at);
    return attempt(change, change.run).then(() => undefined);
  };

  const wrapped: DatabaseHistory = {
    ...history,
    updateRow(row, patch) {
      if (!batch) return place(row, patch, null, {});
      batch.cells.set(row.id, { ...batch.cells.get(row.id), ...patch });
      redraw();
      return history.updateRow(base(row), patch);
    },
    createRow: (values, at) => save(() => history.createRow(values, at)),
    deleteRows(rows) {
      const run = (): Promise<void> => history.deleteRows(rows.map(base));
      const change = batch ?? newChange(run);
      for (const r of rows) change.gone.add(r.id);
      if (!batch) return attempt(change, run);
      redraw();
      return run();
    },
    moveRow(row, at, previous) {
      if (!batch) return place(row, null, at, previous);
      batch.places.set(row.id, at);
      redraw();
      return history.moveRow(row, at, previous);
    },
    batch(run) {
      if (batch) return run();
      const together = async (): Promise<Awaited<ReturnType<typeof run>>> => {
        batch = change;
        try {
          return await history.batch(run);
        } finally {
          batch = null;
        }
      };
      const change = newChange(together);
      return attempt(change, together);
    },
    undo: () => save(() => history.undo()),
    redo: () => save(() => history.redo()),
  };

  const adapter: DatabaseAdapter = {
    schema: (id) => store.schema(id),
    rows: (id, query) => store.rows(id, query),
    can: (action, id) => store.can(action, id),
    createRow: (id, values, at) => save(() => store.createRow(id, values, at)),
    updateRow: (id, patch) => save(() => store.updateRow(id, patch)),
    deleteRows: (ids) => save(() => store.deleteRows(ids)),
    moveRow: (id, at) => save(() => store.moveRow(id, at)),
    updateSchema: (id, ops) => save(() => store.updateSchema(id, ops)),
    saveView(id, view) {
      changes = changes.filter((c) => !(c.state === "failed" && c.view?.id === view.id));
      return save(() => store.saveView(id, view), view);
    },
    deleteView: (id, view) => save(() => store.deleteView(id, view)),
    ...optional(store, "createDatabase"),
    ...optional(store, "duplicateDatabase"),
    ...optional(store, "restoreRows"),
    ...optional(store, "titles"),
    ...optional(store, "databases"),
    ...optional(store, "failed"),
  };
  return {
    adapter,
    history: wrapped,
    place,
    version,
    failed: () => changes.filter((c) => c.state === "failed").length,
    async retry() {
      for (const change of changes.filter((c) => c.state === "failed")) {
        try {
          await attempt(change, change.run);
        } catch {
          return; // still away: the others wait behind it
        }
      }
    },
    discard() {
      changes = changes.filter((c) => c.state !== "failed");
      redraw();
    },
    rows(stored) {
      lastRows = stored;
      const now = changes.filter((c) => c.state !== "saved" || isUnseen(c, stored));
      const patches = new Map<string, Patch>();
      const gone = new Set<string>();
      for (const c of now) {
        for (const [id, patch] of c.cells) patches.set(id, { ...patches.get(id), ...patch });
        for (const id of c.gone) gone.add(id);
      }
      let rows = gone.size > 0 ? stored.filter((r) => !gone.has(r.id)) : stored;
      if (patches.size > 0)
        rows = rows.map((row) => {
          const patch = patches.get(row.id);
          const news = patch && Object.keys(patch).some((k) => row.values[k] !== patch[k]);
          return news ? { ...row, values: { ...row.values, ...patch } } : row;
        });
      for (const c of now) for (const [id, at] of c.places) rows = placed(rows, id, at);
      return rows;
    },
    view(stored) {
      lastViews.set(stored.id, stored);
      const newest = changes.findLast(
        (c) => c.view?.id === stored.id && (c.state !== "saved" || c.seen?.view === stored),
      );
      return newest?.view ?? stored;
    },
  };
}
