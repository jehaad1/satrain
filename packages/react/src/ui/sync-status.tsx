import type { PresenceUser, SatrainEditor, SyncStatus } from "@satrain/core";
import { useRef, useSyncExternalStore } from "react";

const NO_STATUS = { subscribe: () => () => undefined, getSnapshot: () => 0 } as const;

/**
 * Live sync state of an editor (`null` when it has no sync adapter).
 * @example
 * ```tsx
 * import { useEditor, useSyncStatus } from "@satrain/react";
 *
 * export const State = () => <span>{useSyncStatus(useEditor())?.status}</span>;
 * ```
 */
export function useSyncStatus(
  editor: SatrainEditor,
): { readonly status: SyncStatus; readonly pending: number; readonly locked: boolean } | null {
  const sync = editor.sync;
  const status = useSyncExternalStore(
    sync?.status.subscribe ?? NO_STATUS.subscribe,
    sync?.status.getSnapshot ?? (() => "synced" as SyncStatus),
    () => "synced" as SyncStatus,
  );
  const pending = useSyncExternalStore(
    sync?.pending.subscribe ?? NO_STATUS.subscribe,
    sync?.pending.getSnapshot ?? NO_STATUS.getSnapshot,
    () => 0,
  );
  const mode = useSyncExternalStore(
    (cb) => editor.subscribe(cb),
    () => editor.mode,
    () => editor.mode,
  );
  return sync ? { status, pending, locked: mode === "readOnly" || mode === "locked" } : null;
}

// module-state-ok: an empty list that nobody writes to
const NOBODY: readonly PresenceUser[] = [];
const NO_PEOPLE = { subscribe: () => () => undefined, getSnapshot: () => NOBODY } as const;

/**
 * Everyone else in the document now.
 * @example
 * ```tsx
 * import { useEditor, usePeople } from "@satrain/react";
 *
 * export const Count = () => <span>{usePeople(useEditor()).length}</span>;
 * ```
 */
export function usePeople(editor: SatrainEditor): readonly PresenceUser[] {
  const users = editor.sync?.presence?.users ?? NO_PEOPLE;
  return useSyncExternalStore(users.subscribe, users.getSnapshot, () => NOBODY);
}

/** What of a person is in their face. */
const faceOf = (p: PresenceUser | undefined): string =>
  p ? [p.id, p.name, p.color, p.avatarUrl, !p.selection].join("\n") : "";

/**
 * The people whose faces are shown. Where they are changes with every letter anybody writes; this list changes only
 * when somebody comes, goes, or enters or leaves the text.
 */
export function useFaces(editor: SatrainEditor): readonly PresenceUser[] {
  const users = editor.sync?.presence?.users ?? NO_PEOPLE;
  const last = useRef(NOBODY);
  const faces = (): readonly PresenceUser[] => {
    const now = users.getSnapshot();
    const same =
      now.length === last.current.length &&
      now.every((p, i) => faceOf(p) === faceOf(last.current[i]));
    if (!same) last.current = now;
    return last.current;
  };
  return useSyncExternalStore(users.subscribe, faces, () => NOBODY);
}
