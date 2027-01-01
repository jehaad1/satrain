import type { UploadKind } from "../../uploads/types.ts";
import type { LoaderView, MediaDriver, MediaLoader, SignedUrl } from "./loader.ts";

/** Refresh a signed URL this long before it expires. */
const REFRESH_SKEW_MS = 30_000;
const MIN_FRESH_MS = 10_000;
/** An address whose end the host did not tell is opened again without asking for this long. */
const SOON_MS = 60_000;

const SIGNED = /[?&](?:x-amz-signature|signature|sig|token|se|expires)=/i;

/** A cache-busting variant of a URL (never for signed URLs: those are re-resolved instead). */
export function retryUrl(url: string, attempt: number): string {
  if (SIGNED.test(url)) return `${url.split("#")[0]}#satrain-retry-${attempt}`;
  const [base = "", hash] = url.split("#", 2);
  const joined = `${base}${base.includes("?") ? "&" : "?"}satrain-retry=${attempt}`;
  return hash === undefined ? joined : `${joined}#${hash}`;
}

const fresh = (loader: MediaLoader, entry: SignedUrl | undefined): boolean =>
  entry !== undefined &&
  (entry.expiresAt === null || entry.expiresAt - loader.now() > MIN_FRESH_MS);

/** Ask the host for a signed address and keep it; whoever asks meanwhile gets the same answer. */
function sign(loader: MediaLoader, src: string, kind: UploadKind): Promise<SignedUrl> {
  const same = loader.asked.get(src);
  if (same !== undefined) return same;
  const { resolveUrl } = loader;
  const answer = (async (): Promise<SignedUrl> => {
    const out = resolveUrl ? await resolveUrl(src, { kind }) : src;
    return typeof out === "string"
      ? { url: out, expiresAt: null }
      : { url: out.url, expiresAt: out.expiresAt ?? null };
  })();
  loader.asked.set(src, answer);
  const done = (): void => void loader.asked.delete(src);
  answer.then(done, done);
  return answer;
}

/** An address to show something with, for whoever draws it alone (a cover, a row's file). */
export async function addressOf(
  loader: MediaLoader,
  src: string,
  kind: UploadKind,
): Promise<string> {
  const { url, expiresAt } = await sign(loader, src, kind);
  loader.cache.set(src, { url, expiresAt: expiresAt ?? loader.now() + SOON_MS });
  return url;
}

/** The signed address of `src` that is still good, if there is one whose end is known. */
export function known(loader: MediaLoader, src: string): string | null {
  const hit = loader.cache.get(src);
  return hit && hit.expiresAt !== null && fresh(loader, hit) ? hit.url : null;
}

/**
 * Open a private file the way its link says (beside the page, under its name). An address that is still good opens at
 * once: a browser may take what opens later for a popup.
 */
export function openSigned(
  loader: MediaLoader,
  link: HTMLAnchorElement,
  src: string,
  kind: UploadKind,
): void {
  const go = (url: string): void => {
    const own = link.cloneNode() as HTMLAnchorElement; // as-ok: the copy of an anchor is an anchor
    own.href = url;
    own.hidden = true;
    link.ownerDocument.body.append(own);
    own.click();
    own.remove();
  };
  const url = known(loader, src);
  if (url) go(url);
  else addressOf(loader, src, kind).then(go, () => loader.onFailed?.(kind, src));
}

/**
 * Drive one media element's loading: resolve a signed URL first when the host has a resolver, refresh it before it
 * expires or when the element fails, retry a failed load with backoff (a CDN that is not consistent yet), and give
 * up with a reported error. Without a resolver it starts at the first failure. Returns a `retry()` that starts over
 * (the user's "Retry" button) and a `dispose()`.
 */
export function takeOver(
  loader: MediaLoader,
  view: LoaderView,
  src: string,
  deferSrc: boolean,
): MediaDriver {
  const el = view.element;
  let manual = 0;
  let attempt = 0;
  let refreshed = false;
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let refreshTimer: ReturnType<typeof setTimeout> | undefined;
  const apply = (url: string): void => {
    const film = "currentTime" in el && el.currentTime > 0 ? el : null;
    const at = film?.currentTime ?? 0;
    const playing = film?.paused === false;
    el.setAttribute("src", url);
    // A new address starts at the beginning: a film or a sound goes on where it was.
    film?.addEventListener(
      "loadedmetadata",
      () => {
        film.currentTime = at;
        if (playing) film.play().catch(() => undefined);
      },
      { once: true },
    );
  };
  const schedule = (fn: () => void, ms: number): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!disposed) fn();
    }, ms);
  };
  const fail = (): void => {
    view.report("error", attempt);
    loader.onFailed?.(view.kind, src);
  };
  const retry = (): void => {
    const delay = loader.retryDelays[attempt];
    if (delay === undefined) {
      fail();
      return;
    }
    attempt += 1;
    view.report("retrying", attempt);
    schedule(() => {
      if (!deferSrc) return apply(retryUrl(src, attempt));
      loader.cache.delete(src); // a failing signed URL must not come back from the cache
      return resolve();
    }, delay);
  };

  function resolve(): void {
    if (!loader.resolveUrl) {
      apply(src);
      return;
    }
    const hit = loader.cache.get(src);
    if (hit && fresh(loader, hit)) {
      apply(hit.url);
      plan(hit.expiresAt);
      return;
    }
    view.report("loading", attempt);
    sign(loader, src, view.kind).then(
      (signed) => {
        loader.cache.set(src, signed);
        if (disposed) return;
        apply(signed.url);
        plan(signed.expiresAt);
      },
      () => {
        if (!disposed) retry();
      },
    );
  }

  /** Swap in a fresh signed URL shortly before the current one expires (images only: no playback to interrupt). */
  function plan(expiresAt: number | null): void {
    clearTimeout(refreshTimer);
    if (expiresAt === null || view.kind !== "image" || !loader.resolveUrl) return;
    const wait = Math.max(1000, expiresAt - loader.now() - REFRESH_SKEW_MS);
    refreshTimer = setTimeout(() => {
      loader.cache.delete(src);
      if (disposed) return;
      sign(loader, src, view.kind).then(
        (next) => {
          if (disposed) return;
          const probe = new (el.ownerDocument.defaultView?.Image ?? Image)();
          probe.onload = () => {
            if (disposed) return;
            loader.cache.set(src, next);
            apply(next.url);
            plan(next.expiresAt);
          };
          probe.src = next.url;
        },
        () => undefined,
      );
    }, wait);
  }

  const onError = (): void => {
    if (disposed) return;
    if (loader.resolveUrl && !refreshed) {
      // The signed URL may simply have expired: sign again once before treating it as a failure.
      refreshed = true;
      loader.cache.delete(src);
      resolve();
      return;
    }
    retry();
  };
  const onLoaded = (): void => {
    if (disposed) return;
    attempt = 0;
    view.report("ready", 0);
  };
  el.addEventListener("error", onError);
  el.addEventListener("load", onLoaded);
  el.addEventListener("loadeddata", onLoaded);
  if (deferSrc) resolve();
  else onError();

  return {
    retry() {
      attempt = 0;
      refreshed = false;
      view.report("loading", 0);
      if (deferSrc) {
        loader.cache.delete(src);
        resolve();
      } else apply(retryUrl(src, 1000 + ++manual));
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      clearTimeout(refreshTimer);
      el.removeEventListener("error", onError);
      el.removeEventListener("load", onLoaded);
      el.removeEventListener("loadeddata", onLoaded);
    },
  };
}
