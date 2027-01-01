import type { SatrainEditor } from "@satrain/core";
import { type Accessor, isServer, onCleanup, useMemo, useSignal } from "@shadow-js/core";

/** Read a selected value from an editor that is already available. */
export function useEditorState<T>(
  editor: SatrainEditor,
  selector: (editor: SatrainEditor) => T,
  equals?: (a: T, b: T) => boolean,
): Accessor<T>;
/** Follow an editor signal. The value is undefined until mount and after disposal. */
export function useEditorState<T>(
  editor: Accessor<SatrainEditor | null | undefined>,
  selector: (editor: SatrainEditor) => T,
  equals?: (a: T, b: T) => boolean,
): Accessor<T | undefined>;
/** A lazy selection. One notification invalidates it until a reader asks again. */
export function useEditorState<T>(
  editor: SatrainEditor | Accessor<SatrainEditor | null | undefined>,
  selector: (editor: SatrainEditor) => T,
  equals: (a: T, b: T) => boolean = Object.is,
): Accessor<T | undefined> {
  const [changed, invalidate] = useSignal(0);
  return useMemo(
    () => {
      const current = typeof editor === "function" ? editor() : editor;
      if (!current) return undefined;
      if (!isServer) {
        changed();
        const stop = current.subscribe(() => {
          stop();
          invalidate((n) => n + 1);
        });
        onCleanup(stop);
      }
      return selector(current);
    },
    { lazy: true, equals: (a, b) => (a === undefined || b === undefined ? a === b : equals(a, b)) },
  );
}
