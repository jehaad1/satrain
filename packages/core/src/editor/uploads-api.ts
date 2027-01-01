import type { Emitter } from "../events/emitter.ts";
import type { EventMap } from "../events/types.ts";
import type { UploadBridge } from "../features/media/bridge.ts";
import { follow, mediaDriver, shouldDefer } from "../features/media/loader.ts";
import { findUploadNode, UPLOADS_REFRESH } from "../features/media/uploads-plugin.ts";
import type { Translator } from "../i18n/translator.ts";
import type { MessageKey } from "../i18n/types.ts";
import { placeOf } from "../internal/hold.ts";
import type { Kernel } from "../kernel/index.ts";
import { dropPoint } from "../paste/drop-point.ts";
import type { PolicyGuard } from "../policy/policy.ts";
import type { BlobStore } from "../uploads/blob-store.ts";
import type { UploadDesk } from "../uploads/desk.ts";
import type {
  RejectReason,
  Transport,
  Uploader,
  UploadId,
  UploadKind,
  UploadRecord,
} from "../uploads/types.ts";

/** Host hook that measures a file before upload (pixel size / duration): browsers use `createImageBitmap`. */
export type MeasureFile = (
  file: File,
  kind: UploadKind,
) => Promise<{ width?: number; height?: number; durationMs?: number } | null>;

/** Options of `editor.uploads` (host adapter plus test/native hooks). */
export interface UploadSettings {
  /** Replace the default XHR/fetch transport (tests, native hosts). */
  readonly transport?: Transport;
  readonly measure?: MeasureFile;
  /**
   * Keep the bytes of unfinished uploads in a durable {@link BlobStore} so a reload or crash does not lose them
   * (EC-STO-12): `resume()` (called for you at start-up) re-queues them under their placeholders. Files above
   * `maxBytes` (default 25 MB) are not kept; their placeholder shows "interrupted" with a "choose the file again"
   * action. Use one store per document (or user): blobs whose placeholder is gone are removed after `maxAgeMs`
   * (default 7 days).
   */
  readonly persist?: {
    readonly store: BlobStore;
    readonly maxBytes?: number;
    readonly maxAgeMs?: number;
  };
}

/** Outcome of {@link UploadsApi.resume}. */
export interface ResumeResult {
  /** Placeholders whose file was re-queued. */
  readonly resumed: number;
  /** Placeholders with no persisted file (too large, storage refused, cleared): they need the file again. */
  readonly missing: number;
  /** Persisted files of vanished placeholders removed because they are older than `maxAgeMs`. */
  readonly discarded: number;
}

/** Outcome of {@link UploadsApi.insertFiles}. */
export interface InsertFilesResult {
  readonly inserted: readonly {
    readonly id: UploadId;
    readonly name: string;
    readonly kind: UploadKind;
  }[];
  readonly rejected: readonly { readonly name: string; readonly reason: RejectReason }[];
}

/** A file that was sent with {@link UploadsApi.storeFile}. */
export interface StoredFile {
  readonly name: string;
  readonly url: string;
  readonly mime: string;
  readonly size: number;
}

/** State of the placeholder bound to an upload id. */
export type UploadState = "uploading" | "failed" | "interrupted" | "done";

/** `editor.uploads`. */
export interface UploadsApi {
  /** An `uploader` adapter was supplied. */
  readonly enabled: boolean;
  /**
   * Validate files (content sniffing, limits), insert one placeholder per accepted file: in order, at `pos` or the
   * caret, as ONE undo step: and start uploading (EC-MED-01). Rejected files never get a placeholder.
   */
  insertFiles(
    files: readonly File[],
    options?: {
      readonly pos?: number;
      /** In front of the block at `pos` instead of after it, where it may stand there. */
      readonly before?: boolean;
    },
  ): Promise<InsertFilesResult>;
  /**
   * Check and send a file that has no place in the text (a file of a database row): the same limits, uploader and
   * progress (`list()`) as any other. Resolves to where it is, or `null` when it was refused, failed or canceled (the
   * person was told).
   */
  storeFile(file: File, onStart?: (uploadId: UploadId) => void): Promise<StoredFile | null>;
  /** Retry a failed upload (the bytes are still in memory). */
  retry(uploadId: string): boolean;
  /** Abort the upload and remove its placeholder. */
  cancel(uploadId: string): boolean;
  get(uploadId: string): UploadRecord | undefined;
  list(): readonly UploadRecord[];
  /** Uploads still queued or running: the unsaved-work guard (EC-MED-16). */
  pending(): number;
  stateOf(uploadId: string): UploadState;
  /**
   * Re-queue the persisted files of placeholders that are in the document (`uploads.persist`). Runs once at start-up;
   * call it again after loading another document.
   */
  resume(): Promise<ResumeResult>;
  /** Give an interrupted placeholder the file the person picked again; resolves `true` when it was accepted. */
  attachFile(uploadId: string, file: File): Promise<boolean>;
  /**
   * For the click of a link or a button of your own that opens or saves a file: a private address is signed first
   * ({@link Uploader.resolveUrl}), an ordinary one is left to the browser.
   *
   * @example
   * <a href={src} target="_blank" onClick={(e) => editor.uploads.follow(e, e.currentTarget, "file")}>Open</a>
   * @since 0.1.0
   */
  follow(event: Pick<Event, "preventDefault">, link: HTMLAnchorElement, kind: UploadKind): void;
  /**
   * The address to show a stored file with: `src` itself, or a signed one of a private store
   * ({@link Uploader.resolveUrl}), which is asked for once and kept while it is good.
   *
   * @since 0.1.0
   */
  addressOf(src: string, kind: UploadKind): string | Promise<string>;
  subscribe(listener: () => void): () => void;
}

/** What {@link createUploadsApi} needs from the editor. */
export interface UploadsDeps {
  /** Nothing given: files are kept in the document. `false`: the editor takes no files. */
  readonly uploader: Uploader | false | undefined;
  readonly settings: UploadSettings | undefined;
  readonly kernel: () => Kernel | null;
  readonly bridge: UploadBridge;
  readonly features: ReadonlySet<string>;
  readonly emitter: Emitter<EventMap>;
  readonly policy: PolicyGuard;
  readonly t: Translator;
  readonly canEdit: () => boolean;
  readonly newId: () => string;
}

/** What the upload queue tells the editor (internal). */
export interface UploadsShell {
  readonly deps: UploadsDeps;
  /** Say that something went wrong; the notice's code is the message's key unless another is given. */
  readonly say: (key: MessageKey, name?: string, code?: string, inPlace?: boolean) => void;
  /** Whoever shows uploads hears that something changed. */
  readonly tell: () => void;
  /** Draw the placeholders again, and tell. */
  readonly refresh: () => void;
}

const MB = 1024 * 1024;
/** No uploader was given: files live in the document. Small pictures as they are, large ones made smaller. */
// module-state-ok: immutable adapter without state
const IN_DOCUMENT: Uploader = {
  sign: () => Promise.reject(new Error("unused")),
  upload: async (request, progress) =>
    (await import("../uploads/in-document.ts")).keepInDocument(request, progress),
  limits: {
    video: { maxBytes: 8 * MB },
    audio: { maxBytes: 8 * MB },
    file: { maxBytes: 8 * MB },
  },
};

// module-state-ok: the immutable answer of an editor that has no uploads
const NONE: readonly UploadRecord[] = [];

/** Build `editor.uploads`; without an `uploader` files are kept in the document; with `uploader: false` it takes none. */
export function createUploadsApi(deps: UploadsDeps): {
  api: UploadsApi;
  /** Where dropped files go. */
  place: typeof dropPoint;
  dispose(): void;
} {
  const { bridge, emitter, t } = deps;
  const uploader = deps.uploader === false ? null : (deps.uploader ?? IN_DOCUMENT);
  // EC-MED-18/19: media views sign private URLs through the host's resolver and retry failed loads.
  bridge.loader.resolveUrl = uploader?.resolveUrl ? uploader.resolveUrl.bind(uploader) : null;
  if (uploader?.loadRetryDelays) bridge.loader.retryDelays = uploader.loadRetryDelays;
  bridge.loader.onFailed = () =>
    emitter.emit("notice", {
      code: "media.load-failed",
      // People read this (hosts show notices); the address stays out: a signed URL carries its credentials.
      message: t.t("media.loadFailed"),
      level: "warning",
      inPlace: true,
    });
  const listeners = new Set<() => void>();
  /** Say that something about uploads went wrong; the notice's code is the message's key unless another is given. */
  const say: UploadsShell["say"] = (key, name = "", code = key, inPlace = false) =>
    emitter.emit("notice", { code, message: t.t(key, { name }), level: "warning", inPlace });
  const tell = (): void => {
    for (const l of [...listeners]) l();
  };
  const refresh = (): void => {
    const kernel = deps.kernel();
    if (kernel && !kernel.isDestroyed)
      kernel.dispatch(
        kernel.state.tr.setMeta(UPLOADS_REFRESH, true).setMeta("addToHistory", false),
      );
    tell();
  };
  // The queue and all that goes with it comes with the first file (or the first placeholder a document brings).
  let desk: UploadDesk | null = null;
  let closed = false;
  const open = async (): Promise<UploadDesk | null> => {
    if (!uploader || closed) return null;
    const [{ openDesk }] = await Promise.all([
      import("../uploads/desk.ts"),
      import("../uploads/intake.ts"), // what the queue asks for next
    ]);
    if (!closed) desk ??= openDesk(uploader, { deps, say, tell, refresh });
    return desk;
  };
  /** Those of the files that the host allows; the person is told once about the others. */
  const allowed = (files: readonly File[]): File[] => {
    if (!uploader || !deps.canEdit()) return []; // EC-MED-29: read-only editors take no files, silently
    const some = files.filter(
      ({ type, size }) => deps.policy.check({ action: "upload", detail: type, size }) === true,
    );
    if (some.length < files.length) say("upload.denied");
    return some;
  };
  /** The queue, when there is anything for it; else the person was told why not. */
  const taker = async (files: readonly File[]): Promise<UploadDesk | null> => {
    if (files.length === 0) return null;
    const ready = await open().catch(() => null);
    if (!ready && !closed) for (const { name } of files) say("upload.failed", name);
    return ready;
  };
  bridge.draw = (place) => {
    // At once when the queue is there: the file is seen in the same frame its place appears in.
    if (desk) return desk.draw(place);
    let gone = false;
    let stop: (() => void) | undefined;
    open().then(
      (d) => {
        if (!gone) stop = d?.draw(place);
      },
      () => undefined, // offline: the words of the plain box
    );
    return () => {
      gone = true;
      stop?.();
    };
  };

  const api: UploadsApi = {
    enabled: uploader !== null,
    async insertFiles(files, options = {}) {
      if (!uploader) say("upload.noUploader");
      const some = allowed(files);
      const editable = uploader !== null && deps.canEdit();
      const denied = files
        .filter((file) => editable && !some.includes(file))
        .map(({ name }) => ({ name, reason: "denied" as const }));
      // The queue's code and the size of a picture take their time: the place is where it was asked for.
      const kernel = deps.kernel();
      const place = kernel ? placeOf(kernel.state.selection) : undefined;
      let { pos } = options;
      const off = kernel?.onTransaction(({ transaction, appended }) => {
        for (const tr of [transaction, ...appended]) {
          place?.(tr);
          if (pos !== undefined) pos = tr.mapping.map(pos);
        }
      });
      const to = {
        at: () => pos,
        ...(place ? { place } : {}),
        ...(options.before ? { before: true } : {}),
      };
      try {
        const { inserted, rejected } = (await (await taker(some))?.insert(some, to)) ?? {
          inserted: [],
          rejected: [],
        };
        return { inserted, rejected: [...denied, ...rejected] };
      } finally {
        off?.();
      }
    },
    storeFile: async (file, onStart) =>
      (await taker(allowed([file])))?.store(file, onStart) ?? null,
    retry: (id) => bridge.manager?.retry(id) ?? false,
    cancel(id) {
      const kernel = deps.kernel();
      const at = kernel ? findUploadNode(kernel.state.doc, id) : null;
      if (kernel && at && deps.canEdit())
        kernel.dispatch(kernel.state.tr.delete(at.pos, at.pos + at.node.nodeSize)); // the plugin forgets the upload
      else bridge.manager?.forget(id);
      return at !== null;
    },
    get: (id) => bridge.manager?.get(id),
    list: () => bridge.manager?.list() ?? NONE,
    pending: () => bridge.manager?.pending() ?? 0,
    stateOf(id) {
      const status = bridge.manager?.get(id)?.status;
      if (!status) return bridge.resuming ? "uploading" : "interrupted";
      if (status === "done") return status;
      return status === "failed" || status === "aborted" ? "failed" : "uploading";
    },
    resume: () => resume(),
    attachFile: async (id, file) => (await taker(allowed([file])))?.attach(id, file) ?? false,
    follow: (event, link, kind) => follow(bridge.loader, event, link, kind),
    addressOf(src, kind) {
      const { loader } = bridge;
      if (!shouldDefer(loader, src)) return src;
      return (
        mediaDriver.peek()?.known(loader, src) ??
        mediaDriver.load().then((late) => late.addressOf(loader, src, kind))
      );
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };

  /** The persisted-upload resume pass (EC-STO-12). */
  async function resume(): Promise<ResumeResult> {
    const none: ResumeResult = { resumed: 0, missing: 0, discarded: 0 };
    if (!uploader || !deps.settings?.persist || !deps.kernel()) return none;
    bridge.resuming = true;
    refresh();
    try {
      return (await (await open())?.resume()) ?? none;
    } finally {
      bridge.resuming = false;
      refresh();
    }
  }
  if (deps.settings?.persist && uploader) queueMicrotask(() => void resume());
  return {
    api,
    place: dropPoint,
    dispose() {
      closed = true;
      desk?.close();
      listeners.clear();
      bridge.draw = null;
    },
  };
}
