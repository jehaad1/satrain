import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, rename, truncate, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { RoomStore } from "@satrain/collab/server";

/** An update with its length in front, so that a file cut off by a crash loses its last entry only. */
function framed(update: Uint8Array): Uint8Array {
  const out = new Uint8Array(4 + update.length);
  new DataView(out.buffer).setUint32(0, update.length);
  out.set(update, 4);
  return out;
}

/** Each room is one file in `folder`: updates are added at its end, and it is rewritten short when the room empties. */
export function fileStore(folder: string): RoomStore {
  // The hash tells apart what a disk may not: `Notes` and `notes`, or two names that are too long for a file.
  const fileOf = (room: string): string => {
    const hash = createHash("sha256").update(room).digest("hex").slice(0, 32);
    return join(folder, `${encodeURIComponent(room).slice(0, 60)}-${hash}.bin`);
  };
  return {
    async load(room) {
      await mkdir(folder, { recursive: true });
      const file = await readFile(fileOf(room)).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return new Uint8Array();
        throw error;
      });
      const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
      const updates: Uint8Array[] = [];
      let at = 0;
      while (at + 4 <= file.length) {
        const length = view.getUint32(at);
        if (at + 4 + length > file.length) break;
        updates.push(new Uint8Array(file.subarray(at + 4, at + 4 + length)));
        at += 4 + length;
      }
      // Half an entry, left by a crash: what is added next must not follow it.
      if (at < file.length) await truncate(fileOf(room), at);
      return updates;
    },
    append: (room, update) => appendFile(fileOf(room), framed(update)),
    async compact(room, state) {
      const file = fileOf(room);
      await writeFile(`${file}.new`, framed(state));
      await rename(`${file}.new`, file); // whole or not at all
    },
  };
}
