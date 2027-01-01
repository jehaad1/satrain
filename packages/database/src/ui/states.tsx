import type { Translator } from "@satrain/core";
import { rectOf } from "@satrain/react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { DatabaseAdapter } from "../adapter.ts";
import type { View } from "../model.ts";
import { createDatabaseHistory } from "../undo.ts";
import { createSaves, type Saves } from "../view/saves.ts";
import { useStoreValue } from "./hooks.ts";

type T = Translator["t"];

/** Lines (or cards) where the rows will be. They wait a moment before they show, so a quick store never flashes them. */
export function Skeleton({
  t,
  type,
  head = false,
}: {
  readonly t: T;
  readonly type: View["type"];
  /** The database itself is not here yet: its name and its tabs are drawn too. */
  readonly head?: boolean;
}): React.JSX.Element {
  const shape = type === "board" || type === "gallery" ? type : "rows";
  return (
    <div className="satrain-db-skeleton" role="status" data-shape={shape}>
      <span className="satrain-sr-only">{t("database.loading")}</span>
      {head ? <i data-head="" /> : null}
      <div aria-hidden="true">
        {Array.from({ length: shape === "rows" ? 5 : 3 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the same bars for as long as it is drawn
          <i key={i} />
        ))}
      </div>
    </div>
  );
}

/** Something could not be loaded; `retry` asks for it again. */
export function LoadFailed({
  text,
  t,
  retry,
}: {
  readonly text: string;
  readonly t: T;
  readonly retry: () => void;
}): React.JSX.Element {
  useOnline(retry);
  return (
    <div className="satrain-db-empty" role="alert">
      <span>{text}</span>
      <button type="button" className="satrain-btn" onClick={retry}>
        {t("database.retry")}
      </button>
    </div>
  );
}

/** The network is back: what failed without it is tried again by itself. */
function useOnline(again: () => void): void {
  useEffect(() => {
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [again]);
}

/** The adapter and history of one database, with changes that stay on the screen until they are saved. */
export function useSaves(adapter: DatabaseAdapter, databaseId: string): Saves {
  const saves = useMemo(
    () => createSaves(adapter, createDatabaseHistory(adapter, databaseId)),
    [adapter, databaseId],
  );
  useStoreValue(saves.version);
  return saves;
}

/** How much of the database is below the window: its notices stand above that, where they are seen. */
function useBelow(bar: HTMLElement | null): void {
  useLayoutEffect(() => {
    const root = bar?.closest<HTMLElement>(".satrain-db");
    const win = bar?.ownerDocument.defaultView;
    if (!bar || !root || !win) return;
    const place = (): void => {
      const box = rectOf(root);
      const seen = win.visualViewport;
      const end = seen ? seen.offsetTop + seen.height : win.innerHeight; // geometry-ok: the window as it is seen
      const room = Math.max(0, box.height - 2 * rectOf(bar).height);
      const below = Math.min(room, Math.max(0, box.bottom - end));
      bar.style.setProperty("--satrain-db-below", `${Math.round(below)}px`);
    };
    place();
    win.addEventListener("scroll", place, { capture: true, passive: true });
    win.addEventListener("resize", place);
    win.visualViewport?.addEventListener("resize", place);
    return () => {
      win.removeEventListener("scroll", place, true);
      win.removeEventListener("resize", place);
      win.visualViewport?.removeEventListener("resize", place);
    };
  }, [bar]);
}

/** How long a message stays (ms). */
const TOLD = 6000;

/** A message about what just happened, for a moment. */
export function Told({
  message,
  onDone,
}: {
  readonly message: string;
  readonly onDone: () => void;
}): React.JSX.Element {
  const [bar, setBar] = useState<HTMLElement | null>(null);
  useBelow(bar);
  const done = useRef(onDone);
  done.current = onDone;
  // biome-ignore lint/correctness/useExhaustiveDependencies: another message starts the time again
  useEffect(() => {
    const timer = setTimeout(() => done.current(), TOLD);
    return () => clearTimeout(timer);
  }, [message]);
  return (
    <div ref={setBar} className="satrain-db-bulk satrain-db-unsaved" role="status">
      <span className="satrain-db-bulk__count">{message}</span>
    </div>
  );
}

/** What was not saved, or not loaded anew while older rows are shown: how much, and what to do about it. */
export function Unsaved({
  saves,
  again,
  t,
}: {
  readonly saves: Saves;
  readonly again: (() => void) | null;
  readonly t: T;
}): React.JSX.Element | null {
  const failed = saves.failed();
  const [bar, setBar] = useState<HTMLElement | null>(null);
  useBelow(bar);
  const [trying, setTrying] = useState(0);
  const retry = useCallback((): void => {
    const count = saves.failed();
    if (count === 0) return;
    setTrying((now) => now || count);
    void saves.retry().finally(() => setTrying(0));
  }, [saves]);
  useOnline(retry);
  // Closing the page now would lose them.
  useEffect(() => {
    if (failed === 0) return;
    const warn = (e: BeforeUnloadEvent): void => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [failed]);
  const count = trying || failed;
  if (count === 0)
    return again ? (
      <div ref={setBar} className="satrain-db-bulk satrain-db-unsaved" role="alert">
        <span className="satrain-db-bulk__count">{t("database.error")}</span>
        <button type="button" className="satrain-btn" onClick={again}>
          {t("database.retry")}
        </button>
      </div>
    ) : null;
  return (
    <div ref={setBar} className="satrain-db-bulk satrain-db-unsaved" role="alert">
      <span className="satrain-db-bulk__count">{t("database.notSaved", { count })}</span>
      <button
        type="button"
        className="satrain-btn"
        aria-disabled={trying > 0}
        onClick={() => (trying > 0 ? undefined : retry())}
      >
        {t("database.retry")}
      </button>
      <button type="button" className="satrain-btn" onClick={saves.discard}>
        {t("database.discard")}
      </button>
    </div>
  );
}
