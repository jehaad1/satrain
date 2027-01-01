import { whenIdle } from "../hooks/when-idle.ts";

type Library = typeof import("./floating-lib.ts");

// module-state-ok: the module itself, fetched once and never changed
let loaded: Library | null = null;
// module-state-ok: the fetch under way, forgotten when it fails so that the next overlay asks again
let loading: Promise<Library> | null = null;

/** The library that places menus and popovers, when its chunk (about 8 KB gz) is already here. */
export const floatingLibrary = (): Library | null => loaded;

/** Fetch the library that places menus and popovers (once for the page). */
export function loadFloating(): Promise<Library> {
  loading ??= import("./floating-lib.ts").then(
    (m) => {
      loaded = m;
      return m;
    },
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

/** Fetch it when the browser has nothing better to do, so that the first menu opens without waiting. */
export function warmFloating(win: Window): () => void {
  if (loaded) return () => undefined;
  return whenIdle(win, () => {
    loadFloating().catch(() => undefined);
  });
}
