import type { SatrainEditor } from "@satrain/core";
import { useCallback, useMemo, useRef, useState } from "react";
import type { CellValue, Field, FileRef, Row } from "../model.ts";
import type { DatabaseHistory } from "../undo.ts";

/** A file on its way into a cell. */
export interface PendingFile {
  readonly uploadId: string;
  readonly name: string;
}

/** Files of rows: sending them and putting them in their cell when they have arrived. */
export interface Attachments {
  /** The editor takes files. */
  readonly enabled: boolean;
  readonly add: (row: Row, field: Field, files: readonly File[]) => void;
  /** Files that are still on their way into this cell. */
  readonly pending: (rowId: string, fieldId: string) => readonly PendingFile[];
  readonly drop: (uploadId: string) => void;
}

/** The files a cell holds. */
export const filesOf = (value: CellValue | undefined): readonly FileRef[] =>
  Array.isArray(value)
    ? value.filter((f): f is FileRef => typeof f === "object" && f !== null && "url" in f)
    : [];

/**
 * Sends the files of rows through the editor's uploader. It belongs to the database and not to the cell's editor: a
 * file that takes long still arrives after the editor, or the row's page, was closed.
 */
export function useAttach(
  editor: SatrainEditor,
  history: DatabaseHistory,
  rows: readonly Row[],
): Attachments {
  const [waiting, setWaiting] = useState<ReadonlyMap<string, readonly PendingFile[]>>(new Map());
  const latest = useRef(rows);
  latest.current = rows;
  /** What was written last into a cell, until the rows show it: the next file joins that and does not replace it. */
  const written = useRef(new Map<string, { before: CellValue; after: readonly FileRef[] }>());
  /** The number each arrived file was picked under: files stand in that order, whichever arrives first. */
  const turns = useRef(new Map<string, number>());
  const turn = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());

  const put = useCallback(
    async (row: Row, field: Field, file: FileRef, picked: number): Promise<void> => {
      const key = `${row.id}\u0000${field.id}`;
      const now = latest.current.find((r) => r.id === row.id) ?? row;
      const value = now.values[field.id] ?? null;
      const last = written.current.get(key);
      const held = last && last.before === value ? last.after : filesOf(value);
      const later = held.findIndex((f) => (turns.current.get(f.url) ?? -1) > picked);
      const after =
        later < 0 ? [...held, file] : [...held.slice(0, later), file, ...held.slice(later)];
      turns.current.set(file.url, picked);
      written.current.set(key, { before: value, after });
      await history.updateRow(
        { ...now, values: { ...now.values, [field.id]: held.length > 0 ? held : null } },
        { [field.id]: after },
      );
    },
    [history],
  );
  const leave = useCallback((uploadId: string): void => {
    setWaiting((all) => {
      const next = new Map<string, readonly PendingFile[]>();
      for (const [key, list] of all) {
        const left = list.filter((f) => f.uploadId !== uploadId);
        if (left.length > 0) next.set(key, left);
        else written.current.delete(key);
      }
      if (next.size === 0) turns.current.clear();
      return next;
    });
  }, []);
  const add = useCallback(
    (row: Row, field: Field, files: readonly File[]): void => {
      const key = `${row.id}\u0000${field.id}`;
      for (const file of files) {
        let uploadId = "";
        const picked = turn.current++;
        const sent = editor.uploads.storeFile(file, (id) => {
          uploadId = id;
          setWaiting((all) =>
            new Map(all).set(key, [...(all.get(key) ?? []), { uploadId: id, name: file.name }]),
          );
        });
        // One after the other: each joins what the one before it wrote.
        void sent.then((stored) => {
          queue.current = queue.current
            .then(() => (stored ? put(row, field, stored, picked) : undefined))
            .catch(() => undefined) // the database says what was not saved
            .then(() => leave(uploadId));
        });
      }
    },
    [editor, put, leave],
  );
  return useMemo(
    () => ({
      enabled: editor.uploads.enabled,
      add,
      pending: (rowId, fieldId) => waiting.get(`${rowId}\u0000${fieldId}`) ?? [],
      drop: (uploadId) => {
        editor.uploads.cancel(uploadId);
        leave(uploadId);
      },
    }),
    [editor, add, waiting, leave],
  );
}
