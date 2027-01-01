import type { StoredFile } from "../editor/uploads-api.ts";
import type { UploadManager } from "./manager.ts";
import type { FileLike, RejectReason, UploadId, UploadKind } from "./types.ts";

// module-state-ok: a constant list, never written
const KINDS: ReadonlySet<UploadKind> = new Set(["image", "video", "audio", "file"]);

/**
 * Send one file that is not in the text. A failed one waits for a retry (the tray offers it) and the promise with it;
 * a canceled or forgotten one resolves to `null`.
 */
export async function storeFile(
  manager: UploadManager,
  file: File,
  refused: (reason: RejectReason, name: string) => void,
  onStart?: (id: UploadId) => void,
): Promise<StoredFile | null> {
  const taken = await manager.enqueue(file as FileLike & Blob, { allowed: KINDS }); // as-ok: File is a Blob
  if (!taken.ok) {
    refused(taken.reason, taken.name);
    return null;
  }
  const { id, meta } = taken;
  onStart?.(id);
  return new Promise((resolve) => {
    const check = (): void => {
      const record = manager.get(id);
      if (record?.status === "done" && record.url)
        done({ name: meta.name, url: record.url, mime: meta.mime, size: meta.size });
      else if (!record || record.status === "aborted") done(null);
    };
    const off = manager.subscribe((event) => {
      if (event.record.id === id) check();
    });
    const done = (result: StoredFile | null): void => {
      off();
      resolve(result);
    };
    check();
  });
}
