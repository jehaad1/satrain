import type {
  InsertFilesResult,
  ResumeResult,
  StoredFile,
  UploadsShell,
} from "../editor/uploads-api.ts";
import { setAttrs } from "../features/media/attrs.ts";
import { findUploadNode, UPLOADS_REFRESH } from "../features/media/uploads-plugin.ts";
import { MORE_MESSAGES } from "../i18n/more.ts";
import { insertUploads, REASON_KEY } from "./insert.ts";
import { createUploadManager } from "./manager.ts";
import { drawPlaceholder, type PlaceholderPlace } from "./placeholder.ts";
import { restoreUploads } from "./resume.ts";
import { storeFile } from "./store-file.ts";
import type {
  FileLike,
  RejectReason,
  Uploader,
  UploadId,
  UploadKind,
  UploadMeta,
  UploadRecord,
} from "./types.ts";

const KINDS: readonly UploadKind[] = ["image", "video", "audio", "file"];

/** The queue of one editor and what it does to the document. */
export interface UploadDesk {
  insert(
    files: readonly File[],
    to: Pick<Parameters<typeof insertUploads>[2], "at" | "place" | "before">,
  ): Promise<InsertFilesResult>;
  /** Send a file that is not in the text. */
  store(file: File, onStart?: (id: UploadId) => void): Promise<StoredFile | null>;
  attach(id: string, file: File): Promise<boolean>;
  resume(): Promise<ResumeResult>;
  /** Draw what stands in for media that is still going up; returns what takes it away. */
  draw(place: PlaceholderPlace): () => void;
  close(): void;
}

/** Everything behind `editor.uploads` that is needed only when there is a file: it comes with the first one. */
export function openDesk(uploader: Uploader, shell: UploadsShell): UploadDesk {
  const { deps, say, tell, refresh } = shell;
  const { bridge, emitter, settings, t } = deps;
  // Why a file was not taken, and what can be done about it: words that come with the first file.
  if (!t.has("upload.empty")) t.extend(MORE_MESSAGES);
  const persist = settings?.persist;
  const manager = createUploadManager({
    uploader,
    newId: deps.newId,
    ...(persist
      ? { persist: { store: persist.store, maxBytes: persist.maxBytes ?? 25 * 1024 * 1024 } }
      : {}),
    ...(settings?.transport ? { transport: settings.transport } : {}),
  });
  bridge.manager = manager;
  bridge.waiting = () => t.t("upload.waiting");
  /** Files whose block was taken out before they were up: undo brings the block back, and the file goes on. */
  const taken = new Map<string, { readonly file: Blob; readonly meta: UploadMeta }>();
  bridge.onDeleted = (ids) => {
    for (const id of ids) {
      const file = manager.file(id);
      const meta = manager.get(id)?.meta;
      if (file && meta) taken.set(id, { file, meta });
      manager.forget(id);
    }
  };
  bridge.onBack = (ids) => {
    const back = ids.filter((id) => taken.has(id));
    // The change that brought them is still being applied.
    if (back.length > 0) queueMicrotask(() => back.forEach(sendAgain));
  };
  const sendAgain = (id: string): void => {
    const kept = taken.get(id);
    const doc = deps.kernel()?.state.doc;
    if (!kept || !doc || !findUploadNode(doc, id)) return;
    taken.delete(id);
    manager.restore(id, kept.file, kept.meta, true);
  };
  const cancel = (id: string): void => {
    const kernel = deps.kernel();
    const at = kernel ? findUploadNode(kernel.state.doc, id) : null;
    if (kernel && at && deps.canEdit())
      kernel.dispatch(kernel.state.tr.delete(at.pos, at.pos + at.node.nodeSize));
  };
  const allowed = new Set(KINDS.filter((k) => deps.features.has(k)));
  const refused = (reason: RejectReason, name: string): void =>
    say(REASON_KEY[reason], name, `upload.${reason}`);

  /** Swap finished placeholders for their final URL without touching undo history (EC-MED-12/17). */
  bridge.restore = (state, ids) => {
    const { tr } = state;
    for (const id of ids) {
      const src = manager.finalUrl(id);
      const at = src ? findUploadNode(state.doc, id) : null;
      if (at) setAttrs(tr, at.pos, at.node.attrs, { ...at.node.attrs, src, uploadId: null });
    }
    if (!tr.docChanged) return null;
    return tr.setMeta("addToHistory", false).setMeta(UPLOADS_REFRESH, true);
  };
  const complete = (record: UploadRecord): void => {
    const kernel = deps.kernel();
    const tr = kernel && !kernel.isDestroyed && bridge.restore?.(kernel.state, [record.id]);
    if (tr) kernel.dispatch(tr);
  };

  /** How far the row of a file is drawn, in tenths. */
  const drawn = new Map<string, number>();
  const off = manager.subscribe((event) => {
    emitter.emit("upload", event);
    // The document changes only at the end; whoever shows a progress bar hears about every step (EC-MED-37).
    if (event.type === "progress") {
      const { id, loaded, total, meta } = event.record;
      const tenth = Math.floor((loaded / total) * 10);
      if (meta.kind !== "file" || drawn.get(id) === tenth) return tell();
      drawn.set(id, tenth);
      refresh();
    } else if (event.type === "done") {
      complete(event.record);
      tell();
    } else {
      refresh();
      if (event.record.waiting) emitter.emit("announce", { message: t.t("upload.waiting") });
      if (event.type !== "error") return;
      const { id, meta } = event.record;
      const { name } = meta;
      const doc = deps.kernel()?.state.doc;
      say("upload.failed", name, undefined, doc ? findUploadNode(doc, id) !== null : false);
      emitter.emit("announce", { message: t.t("upload.failed", { name }) });
    }
  });

  const attach = async (id: string, file: File): Promise<boolean> => {
    const kernel = deps.kernel();
    const at = kernel ? findUploadNode(kernel.state.doc, id) : null;
    if (!at || !deps.canEdit()) return false;
    const result = await manager.attach(id, file as FileLike & Blob, {
      allowed,
      kind: at.node.type.name as UploadKind, // as-ok: only media nodes carry an uploadId
    }); // as-ok: File is a Blob
    if (result.ok) refresh();
    else refused(result.reason, result.name);
    return result.ok;
  };

  return {
    insert: (files, to) =>
      insertUploads(manager, files, {
        ...to,
        allowed,
        measure: settings?.measure,
        kernel: deps.kernel,
        refused,
      }),
    store: (file, onStart) => storeFile(manager, file, refused, onStart),
    attach,
    async resume() {
      const kernel = deps.kernel();
      if (!persist || !kernel) return { resumed: 0, missing: 0, discarded: 0 };
      return restoreUploads(manager, persist, kernel.state.doc);
    },
    draw: (place) => drawPlaceholder(place, { bridge, manager, t, attach, cancel }),
    close() {
      off();
      manager.dispose();
      bridge.manager = null;
      bridge.onDeleted = null;
      bridge.restore = null;
      bridge.onBack = null;
      taken.clear();
      bridge.release?.();
    },
  };
}
