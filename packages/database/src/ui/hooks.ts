import type { Store } from "@satrain/core";
import { rectOf } from "@satrain/react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { DatabaseAdapter, SchemaState } from "../adapter.ts";
import type { RowPage, RowQuery } from "../model.ts";
import { createTitles, type Titles } from "../view/titles.ts";

/** Subscribe to a store (stable snapshots, like `useSyncExternalStore` needs). */
export function useStoreValue<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

/** The schema of a database (reactive). */
export function useSchemaState(adapter: DatabaseAdapter, databaseId: string): SchemaState {
  const store = useMemo(() => adapter.schema(databaseId), [adapter, databaseId]);
  return useStoreValue(store);
}

/** Rows state of {@link useRows}. */
export interface RowsState {
  /** The latest page; kept while a new query loads (no flash of emptiness when filtering). */
  readonly page: RowPage | null;
  readonly loading: boolean;
}

/**
 * One reactive page of rows. The query is compared by value (a view re-renders constantly; the adapter must not be
 * re-subscribed each time) and the previous page stays visible while the next one loads.
 */
export function useRows(adapter: DatabaseAdapter, databaseId: string, query: RowQuery): RowsState {
  const key = JSON.stringify(query);
  const stable = useRef<{ key: string; query: RowQuery }>({ key, query });
  if (stable.current.key !== key) stable.current = { key, query };
  const stableQuery = stable.current.query;
  const store = useMemo(
    () => adapter.rows(databaseId, stableQuery),
    [adapter, databaseId, stableQuery],
  );
  const snapshot = useStoreValue(store);
  const last = useRef<RowPage | null>(null);
  if (snapshot !== "loading") last.current = snapshot;
  return {
    page: snapshot === "loading" ? last.current : snapshot,
    loading: snapshot === "loading",
  };
}

/** A clock that ticks once a minute (relative date filters and "today" markers stay right on a long-lived page). */
export function useMinuteClock(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  return Math.floor(now / 60_000) * 60_000;
}

/** Viewport height / width of an element, from a ResizeObserver (no layout reads). */
export function useSize(el: HTMLElement | null): {
  readonly width: number;
  readonly height: number;
} {
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Measured at once, before the browser draws: the observer answers a frame later, and a view that lays itself out by
  // its size would be seen changing.
  useLayoutEffect(() => {
    if (!el) return;
    const win = el.ownerDocument.defaultView;
    if (!win || !("ResizeObserver" in win)) {
      setSize({ width: 800, height: 480 });
      return;
    }
    const take = (width: number, height: number): void =>
      setSize((s) => (s.width === width && s.height === height ? s : { width, height }));
    const style = win.getComputedStyle(el);
    const px = (v: string): number => Number.parseFloat(v) || 0;
    const box = rectOf(el);
    const inner = (size: number, ...edges: readonly string[]): number =>
      Math.max(0, size - edges.reduce((sum, edge) => sum + px(edge), 0));
    take(
      inner(
        box.width,
        style.paddingLeft,
        style.paddingRight,
        style.borderLeftWidth,
        style.borderRightWidth,
      ),
      inner(
        box.height,
        style.paddingTop,
        style.paddingBottom,
        style.borderTopWidth,
        style.borderBottomWidth,
      ),
    );
    const observer = new win.ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box) take(box.width, box.height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return size;
}

/**
 * Which ends of a sideways scroller have more behind them. `room` is how far it can scroll; the scroller reports where
 * it is through `update` (its own scroll event), so nothing here reads layout.
 */
export function useSideEdges(
  el: HTMLElement | null,
  room: number,
): {
  readonly start: boolean;
  readonly end: boolean;
  readonly update: (scrollLeft: number) => void;
} {
  const [at, setAt] = useState<"start" | "middle" | "end">("start");
  const update = useCallback(
    (scrollLeft: number): void => {
      const x = Math.abs(scrollLeft); // negative in a right-to-left block
      setAt(x < 2 ? "start" : x > room - 2 ? "end" : "middle");
    },
    [room],
  );
  // More or fewer columns, or another width: the same place may be another edge now.
  useEffect(() => {
    if (el) update(el.scrollLeft);
  }, [el, update]);
  const scrolls = el !== null && room > 1;
  return { start: scrolls && at !== "start", end: scrolls && at !== "end", update };
}

/** Titles of linked rows, fetched lazily through `adapter.titles` (relation cells show titles, never ids). */
export interface TitleCache extends Omit<Titles, "refresh"> {
  /** Changes whenever the cache does: memo dependencies for anything derived from `titleOf`. */
  readonly version: number;
}

/**
 * The title cache of one mounted database (state is per component: two databases on a page never share it). A new `page`
 * of rows is also how an adapter says that a linked row may have another name.
 */
export function useTitleCache(adapter: DatabaseAdapter, page: RowPage | null): TitleCache {
  const [version, setVersion] = useState(0);
  // A different adapter is a different data source.
  const titles = useMemo(
    () => createTitles(adapter.titles?.bind(adapter), () => setVersion((v) => v + 1)),
    [adapter],
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: the page is the news
  useEffect(() => titles.refresh(), [titles, page]);
  return useMemo(() => ({ ...titles, version }), [titles, version]);
}

/** Whether the main pointer is a finger (rows and handles grow to a touch target). Follows the device while mounted. */
export function useCoarsePointer(): boolean {
  return useSyncExternalStore(
    (notify) => {
      const query = coarseQuery();
      query?.addEventListener("change", notify);
      return () => query?.removeEventListener("change", notify);
    },
    () => coarseQuery()?.matches ?? false,
    () => false,
  );
}

const coarseQuery = (): MediaQueryList | null =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(pointer: coarse)")
    : null;

/** Focus an element that was put on the page to be used at once. */
export function useFocusOnMount(el: HTMLElement | null, on: boolean): void {
  // Before the next key can come: a letter typed right after the press goes into the field, too.
  useLayoutEffect(() => {
    if (el && on) el.focus({ preventScroll: true });
  }, [el, on]);
}

/** Content up to this height (px) is shown whole. */
const WHOLE_PX = 960;

/**
 * `data-whole` of a scroller: rows that need only a little more than its height are all shown, so that a wheel or a
 * finger moves the page and does not stop after the few pixels that were hidden.
 */
export function wholeView(contentPx: number, hasMore: boolean): "" | undefined {
  return contentPx <= WHOLE_PX && !hasMore ? "" : undefined;
}
