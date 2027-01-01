import { type LazyChunk, lazyChunk } from "../../internal/lazy-chunk.ts";
import type { UploadKind } from "../../uploads/types.ts";

/** An address that works for a while (`null` = the host did not say how long). */
export interface SignedUrl {
  readonly url: string;
  readonly expiresAt: number | null;
}

/** What an editor's media loader may do (installed by the uploads API; shared by every media view of one editor). */
export interface MediaLoader {
  /** Signed-GET resolver of the host's uploader (private buckets, EC-MED-19). */
  resolveUrl:
    | ((
        src: string,
        ctx: { readonly kind: UploadKind },
      ) => Promise<string | { readonly url: string; readonly expiresAt?: number }>)
    | null;
  /** Delays (ms) between load retries (EC-MED-18); the sum is the time before the broken state is shown. */
  retryDelays: readonly number[];
  /** Resolved URLs per `src`, so recreating a view (a resize drag) does not sign again. */
  readonly cache: Map<string, SignedUrl>;
  /** Addresses being signed: whoever wants the same one meanwhile gets the same answer. */
  readonly asked: Map<string, Promise<SignedUrl>>;
  /** A media element gave up loading (after every retry). */
  onFailed: ((kind: UploadKind, src: string) => void) | null;
  now: () => number;
}

/** About 8 s in total, then the broken state (EC-MED-18). */
export const DEFAULT_RETRY_DELAYS: readonly number[] = [250, 500, 1000, 2000, 4000];

/** A fresh loader (no resolver, default retries). */
export const createMediaLoader = (): MediaLoader => ({
  resolveUrl: null,
  retryDelays: DEFAULT_RETRY_DELAYS,
  cache: new Map(),
  asked: new Map(),
  onFailed: null,
  now: () => Date.now(),
});

/** The state a media view reports (`data-load-state` on the figure). */
export type LoadState = "loading" | "ready" | "retrying" | "error";

/** Handles the view needs. */
export interface LoaderView {
  /** The `<img>` / `<video>` / `<audio>` element. */
  readonly element: HTMLMediaElement | HTMLImageElement;
  readonly kind: UploadKind;
  /** Called on every state change (the view mirrors it into the DOM). */
  readonly report: (state: LoadState, attempt: number) => void;
}

/** Should the view leave `src` off the element until the host's resolver has signed it? */
export const shouldDefer = (loader: MediaLoader, src: string): boolean =>
  loader.resolveUrl !== null && isNetworkUrl(src);

/** Is this URL one the network serves (not `data:`/`blob:`, which cannot be retried or signed)? */
export const isNetworkUrl = (src: string): boolean => !/^(?:data|blob):/i.test(src);

/** The user's "Retry" and the end of a view. */
export interface MediaDriver {
  readonly retry: () => void;
  readonly dispose: () => void;
}

/**
 * The chunk that signs addresses and tries failed ones again: fetched by the first media that needs either, never by a
 * document that loads fine (internal; tests load it up front).
 *
 * @example
 * await mediaDriver.load();
 * @since 0.1.0
 */
export const mediaDriver: LazyChunk<typeof import("./driver.ts")> = /* @__PURE__ */ lazyChunk(
  () => import("./driver.ts"),
);

/** Follow one media element while it loads. An address to sign, or a failure, is a matter for {@link mediaDriver}. */
export function drive(
  loader: MediaLoader,
  view: LoaderView,
  src: string,
  deferSrc: boolean,
): MediaDriver {
  const el = view.element;
  let driver: MediaDriver | null = null;
  let disposed = false;
  const ready = (): void => view.report("ready", 0);
  const leave = (): void => {
    el.removeEventListener("error", hand);
    el.removeEventListener("load", ready);
    el.removeEventListener("loadeddata", ready);
  };
  const take = (code: typeof import("./driver.ts")): void => {
    if (disposed || driver) return;
    leave();
    driver = code.takeOver(loader, view, src, deferSrc);
  };
  function hand(): void {
    const code = mediaDriver.peek();
    if (code) take(code);
    else
      mediaDriver.load().then(take, () => {
        if (disposed) return;
        view.report("error", 0); // no line: "Retry" asks for all of it again
        loader.onFailed?.(view.kind, src);
      });
  }
  view.report("loading", 0);
  if (deferSrc) hand();
  else if (isNetworkUrl(src)) el.addEventListener("error", hand);
  if (!driver) {
    el.addEventListener("load", ready);
    el.addEventListener("loadeddata", ready);
  }
  return {
    retry() {
      if (driver) driver.retry();
      else {
        view.report("loading", 0);
        if (deferSrc) hand();
        else el.setAttribute("src", src);
      }
    },
    dispose() {
      disposed = true;
      leave();
      driver?.dispose();
    },
  };
}

/**
 * The link of a file, or a download button, was pressed: a private address is signed before it opens (EC-MED-55). An
 * ordinary one is left to the browser.
 */
export function follow(
  loader: MediaLoader,
  event: Pick<Event, "preventDefault">,
  link: HTMLAnchorElement,
  kind: UploadKind,
): void {
  const src = link.getAttribute("href");
  if (!src || !shouldDefer(loader, src)) return;
  event.preventDefault();
  const code = mediaDriver.peek();
  if (code) code.openSigned(loader, link, src, kind);
  else
    mediaDriver.load().then(
      (late) => late.openSigned(loader, link, src, kind),
      () => loader.onFailed?.(kind, src),
    );
}
