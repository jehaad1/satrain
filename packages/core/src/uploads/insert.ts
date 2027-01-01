import type { InsertFilesResult, MeasureFile } from "../editor/uploads-api.ts";
import { insertBlocks, selectionAt } from "../features/behaviors/insert-blocks.ts";
import type { MessageKey } from "../i18n/types.ts";
import { type Place, placeOf } from "../internal/hold.ts";
import { closeHistory, type Kernel, type ProseNode, type Transaction } from "../kernel/index.ts";
import type { UploadManager } from "./manager.ts";
import type { EnqueueResult, FileLike, RejectReason, UploadKind, UploadMeta } from "./types.ts";

/** What is said of a file that was not taken. */
export const REASON_KEY: Readonly<Record<RejectReason, MessageKey>> = {
  empty: "upload.empty",
  "too-large": "upload.tooLarge",
  "type-not-allowed": "upload.typeNotAllowed",
  "type-mismatch": "upload.typeMismatch",
  disabled: "upload.disabled",
  denied: "upload.denied",
  unreadable: "upload.unreadable",
};

function placeholder(kernel: Kernel, meta: UploadMeta, id: string): ProseNode | null {
  const type = kernel.state.schema.nodes[meta.kind];
  if (!type) return null;
  const ratio = meta.width && meta.height ? meta.width / meta.height : null;
  const attrs: Record<string, unknown> =
    meta.kind === "file"
      ? { uploadId: id, name: meta.name, size: meta.size, mime: meta.mime }
      : {
          uploadId: id,
          ...(ratio ? { aspectRatio: ratio } : {}),
          ...(meta.kind === "image" && meta.width && meta.height
            ? { naturalWidth: meta.width, naturalHeight: meta.height }
            : {}),
        };
  return type.createAndFill(attrs);
}

/** Check `files`, put one placeholder per accepted file in the document as one undo step, and start them. */
export async function insertUploads(
  manager: UploadManager,
  files: readonly File[],
  to: {
    /** Where a drop was let go. */
    readonly at?: () => number | undefined;
    /** Where the caret was when the files were given. */
    readonly place?: Place;
    readonly before?: boolean;
    readonly allowed: ReadonlySet<UploadKind>;
    readonly measure: MeasureFile | undefined;
    readonly kernel: () => Kernel | null;
    /** Tell the person why a file was not taken. */
    readonly refused: (reason: RejectReason, name: string) => void;
  },
): Promise<InsertFilesResult> {
  const result = {
    inserted: [] as InsertFilesResult["inserted"][number][],
    rejected: [] as InsertFilesResult["rejected"][number][],
  };
  const sizes = await Promise.all(files.map((f) => to.measure?.(f, "image").catch(() => null)));
  const offered: EnqueueResult[] = [];
  // One after another, so they go up, and are listed, in the order they were chosen.
  for (const [i, file] of files.entries()) {
    const dimensions = sizes[i];
    offered.push(
      await manager.enqueue(file as FileLike & Blob, {
        allowed: to.allowed,
        ...(dimensions ? { dimensions } : {}),
      }), // as-ok: File is a Blob
    );
  }
  const kernel = to.kernel();
  const nodes: ProseNode[] = [];
  for (const r of offered) {
    if (!r.ok) {
      result.rejected.push({ name: r.name, reason: r.reason });
      to.refused(r.reason, r.name);
      continue;
    }
    const node = kernel ? placeholder(kernel, r.meta, r.id) : null;
    if (node) {
      nodes.push(node);
      result.inserted.push({ id: r.id, name: r.meta.name, kind: r.meta.kind });
    } else manager.forget(r.id);
  }
  if (!kernel || nodes.length === 0) return result;
  const { doc, selection } = kernel.state;
  const pos = to.at?.();
  const place = to.place?.();
  // The person writes in another line by now: the files go where they were given, and the caret stays (EC-MED-01).
  const left =
    pos === undefined && place?.$from.doc === doc && !place.$from.sameParent(selection.$from);
  const caret = left ? placeOf(selection) : null;
  const off = kernel.onTransaction(({ transaction, appended }) => {
    for (const tr of [transaction, ...appended]) caret?.(tr);
  });
  const go = (tr: Transaction): void => {
    kernel.dispatch(tr);
  };
  if (pos !== undefined || left) {
    const at = pos === undefined ? null : Math.max(0, Math.min(doc.content.size, pos));
    go(kernel.state.tr.setSelection(at === null && place ? place : selectionAt(doc, at ?? 0)));
  }
  kernel.dispatch(closeHistory(kernel.state.tr)); // one undo step for the batch, separate from typing
  const inserted = insertBlocks(nodes, {
    ...(to.before ? { before: true } : {}),
    dropped: pos !== undefined,
  })(kernel.state, go);
  if (caret) go(kernel.state.tr.setSelection(caret()));
  off();
  if (!inserted) {
    for (const i of result.inserted) manager.forget(i.id);
    return { inserted: [], rejected: result.rejected };
  }
  kernel.dispatch(closeHistory(kernel.state.tr)); // words typed at once under it are undone without it
  return result;
}
