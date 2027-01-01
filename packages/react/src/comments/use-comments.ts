import type { SatrainEditor, Thread } from "@satrain/core";
import { useEffect, useState, useSyncExternalStore } from "react";

// module-state-ok: immutable empty list (stable snapshot identity for useSyncExternalStore)
const NONE: readonly Thread[] = [];
const noop = (): (() => void) => () => undefined;

/**
 * The threads of the editor's comment store (empty without one).
 * @example
 * ```tsx
 * import { useEditor, useThreads } from "@satrain/react";
 *
 * export const Count = () => <span>{useThreads(useEditor()).length}</span>;
 * ```
 */
export function useThreads(editor: SatrainEditor): readonly Thread[] {
  const store = editor.comments.store;
  return useSyncExternalStore(
    store ? store.threads.subscribe : noop,
    store ? store.threads.getSnapshot : () => NONE,
    () => NONE,
  );
}

const orphansOf = (editor: SatrainEditor): ReadonlySet<string> =>
  new Set(editor.comments.orphans().map((t) => t.id));

/**
 * Which threads still have their anchor, recomputed only after the document settles (never per keystroke).
 * `orphaned` are the ones whose text or block is gone.
 */
export function useAnchoredThreads(
  editor: SatrainEditor,
  delayMs = 250,
): { readonly orphaned: ReadonlySet<string> } {
  const threads = useThreads(editor);
  const [orphaned, setOrphaned] = useState<ReadonlySet<string>>(() => orphansOf(editor));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let version = editor.version;
    const off = editor.subscribe(() => {
      if (editor.version === version) return;
      version = editor.version;
      clearTimeout(timer);
      timer = setTimeout(() => setOrphaned(orphansOf(editor)), delayMs);
    });
    return () => {
      off();
      clearTimeout(timer);
    };
  }, [editor, delayMs]);
  // Somebody else's thread arrives a moment before the mark on its words: it is not lost, only early.
  // biome-ignore lint/correctness/useExhaustiveDependencies: looked at again when the threads change
  useEffect(() => {
    const timer = setTimeout(() => setOrphaned(orphansOf(editor)), delayMs);
    return () => clearTimeout(timer);
  }, [editor, threads, delayMs]);
  return { orphaned };
}

/** Is it about a whole block (a picture, a table), and still open? */
export const isOnBlock = (thread: Thread): boolean =>
  thread.anchor.kind === "block" && !thread.resolved;
