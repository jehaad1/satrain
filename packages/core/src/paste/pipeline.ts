import { currentTrigger, openTriggerMeta } from "../features/behaviors/triggers.ts";
import { later } from "../internal/later.ts";
import type { Selection } from "../kernel/index.ts";
import { filesFromDataUrls } from "./data-images.ts";
import { urlsOnly } from "./detect.ts";
import { type Drop, dropPoint } from "./drop-point.ts";
import { type PasteDeps, type PasteOutcome, runPaste } from "./execute.ts";
import { kindsOf } from "./read.ts";
import type { ClipboardPayload } from "./types.ts";
import type { PasteWiring } from "./wire.ts";

/** One paste or drop, read out of its browser event. */
export interface PasteJob {
  readonly payload: ClipboardPayload;
  readonly files: readonly File[];
  readonly origin: "paste" | "drop";
  readonly literal?: boolean;
  /** Where it was dropped. */
  readonly drop?: Drop;
  /** Called by code, not by the browser: no offer to turn a link into a card. */
  readonly silent?: boolean;
}

/** An `<img>` whose source is a base64 image; matched with `replace`, which resets `lastIndex`. */
// module-state-ok: immutable pattern, only used through String.replace
const DATA_IMG =
  /<img\b[^>]*?\bsrc\s*=\s*(["'])(data:image\/(?:png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=\s]+)\1[^>]*>/gi;

/** An `<img>` tag that names its real source elsewhere (lazy loading, `srcset`). */
// module-state-ok: immutable pattern, only used through RegExp.test without the g flag
const LAZY_SOURCE = /\s(?:data-src|data-lazy-src|data-original|data-srcset|srcset)\s*=/i;

/** Everything the executor needs, from the editor's wiring. */
function depsOf(w: PasteWiring): PasteDeps {
  return {
    kernel: w.kernel,
    env: w.env,
    editorId: w.editorId,
    guard: w.guard,
    policy: w.policy,
    settings: w.settings,
    features: w.features,
    t: w.t,
    markdownToDoc: (md) => w.engine.load(md, "markdown").json,
    normalizeBlocks: (content) => {
      const out = w.engine.normalize({ type: "doc", content: [...content] }).json["content"];
      return Array.isArray(out) ? (out as Record<string, unknown>[]) : [];
    },
    notice: (code, message, level = "info") => w.emitter.emit("notice", { code, message, level }),
    onError: w.onError,
    ...(w.onFiles
      ? {
          rehost: (urls: readonly string[], fallback: (failed: readonly string[]) => void) => {
            later(
              import("./rehost.ts"),
              ({ fetchImages }) => {
                void fetchImages(urls).then((done) => {
                  if (done.files.length > 0) w.onFiles?.(done.files);
                  if (done.failed.length > 0) fallback(done.failed);
                });
              },
              () => fallback(urls),
            );
          },
        }
      : {}),
  };
}

/**
 * Base64 images in pasted HTML (Word, Docs) never enter the document as `data:` URLs: the HTML keeps their alt text and
 * the bytes go to the upload pipeline. Returns the payload to paste and a "start uploads" hook.
 */
function withoutDataImages(
  w: PasteWiring,
  payload: ClipboardPayload,
): { readonly payload: ClipboardPayload; readonly start: () => void } {
  const urls: string[] = [];
  const html = payload.html?.replace(DATA_IMG, (tag, _q: string, url: string) => {
    // A lazy-loading page's placeholder: the real picture is named beside it, and the cleaner picks that one.
    if (LAZY_SOURCE.test(tag)) return tag;
    urls.push(url);
    return /\balt\s*=\s*(["'])(.*?)\1/i.exec(tag)?.[2] ?? "";
  });
  if (html === undefined || urls.length === 0) return { payload, start: () => undefined };
  const win = w.env.document?.defaultView;
  return {
    payload: { ...payload, html },
    start: () => {
      const found = win ? filesFromDataUrls(urls, win) : { files: [], skipped: urls.length };
      if (found.skipped > 0)
        w.emitter.emit("notice", {
          code: "paste.imagesDropped",
          message: w.t.t("paste.imagesDropped"),
          level: "warning",
        });
      if (found.files.length > 0) w.onFiles?.(found.files);
    },
  };
}

/** Paste at the selection: the whole pipeline, then what follows from it (uploads, the link offer, the event). */
export function pasteNow(w: PasteWiring, job: PasteJob): PasteOutcome {
  const { payload, files, origin, drop } = job;
  const before = w.kernel()?.state.selection;
  const split = withoutDataImages(w, payload);
  const outcome = runPaste(
    { ...depsOf(w), ...(drop ? { inFront: () => dropPoint(drop).before } : {}) },
    split.payload,
    origin,
    job.literal === true,
  );
  if (!outcome.handled) return outcome;
  if (!job.silent) {
    const lone =
      origin === "paste" && outcome.handledBy === "link" && before?.empty
        ? urlsOnly(payload.text ?? "")
        : null;
    const url = lone?.length === 1 ? lone[0] : undefined;
    if (url && before) w.onUrl?.(url, before.from, w.kernel()?.state.selection.from ?? before.from);
    if (outcome.handledBy === "files") w.onFiles?.(files, drop);
  }
  split.start();
  w.emitter.emit("paste", {
    origin,
    kinds: kindsOf(payload),
    handledBy: outcome.handledBy,
    files,
    ...(drop ? { pos: drop.at.pos } : {}),
  });
  return outcome;
}

/** A paste that waited for this chunk: it lands where it was made, and the caret stays where the person went on. */
export function pasteAt(w: PasteWiring, job: PasteJob, place: Selection): PasteOutcome {
  const kernel = w.kernel();
  if (!kernel) return { handled: false, handledBy: "none", notes: [] };
  const now = kernel.state.selection;
  if (place.eq(now)) {
    return pasteNow(w, job);
  }
  let caret = now.getBookmark();
  // A list the person has opened since (`/`, `@`) stays open: its caret only stands elsewhere for a moment.
  const typed = currentTrigger(kernel.state);
  let from = typed?.from ?? 0;
  kernel.dispatch(kernel.state.tr.setSelection(place));
  const stop = kernel.onTransaction(({ transaction, appended }) => {
    for (const tr of [transaction, ...appended]) {
      caret = caret.map(tr.mapping);
      from = tr.mapping.map(from);
    }
  });
  const outcome = pasteNow(w, job);
  stop();
  const { tr, doc } = kernel.state;
  tr.setSelection(caret.resolve(doc));
  kernel.dispatch(typed ? openTriggerMeta(tr, typed.trigger, from) : tr);
  return outcome;
}
