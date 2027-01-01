import type { SatrainEditor } from "@satrain/core";
import { useCallback, useSyncExternalStore } from "react";

/** The lists of one editor, and who wants to know when one comes, goes, or is hidden by the page. */
interface Panels {
  readonly els: Set<HTMLElement>;
  readonly told: Set<() => void>;
}

// module-state-ok: per editor, and gone with it. A panel may stand anywhere on the page of the host, also outside `<Editor>`.
const panels = new WeakMap<SatrainEditor, Panels>();

const panelsOf = (editor: SatrainEditor): Panels => {
  const all = panels.get(editor) ?? { els: new Set(), told: new Set() };
  panels.set(editor, all);
  return all;
};

/** Say that this element lists the comments of the editor; returns how to take that back. */
export function addPanel(editor: SatrainEditor, el: HTMLElement): () => void {
  const { els, told } = panelsOf(editor);
  const tell = (): void => {
    for (const listener of told) listener();
  };
  els.add(el);
  // A page that has no room for the panel hides it with its own styles.
  const size = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(tell);
  size?.observe(el);
  tell();
  return () => {
    size?.disconnect();
    els.delete(el);
    tell();
  };
}

/** Is a list of the comments in sight? Then a thread opens there, and not a second time beside the words. */
export const hasPanel = (editor: SatrainEditor): boolean =>
  [...(panels.get(editor)?.els ?? [])].some((el) => el.offsetParent !== null && el.offsetWidth > 0); // geometry-ok: is it shown at all

/** {@link hasPanel}, kept up to date. */
export function useHasPanel(editor: SatrainEditor): boolean {
  const subscribe = useCallback(
    (listener: () => void) => {
      const { told } = panelsOf(editor);
      told.add(listener);
      return () => void told.delete(listener);
    },
    [editor],
  );
  return useSyncExternalStore(
    subscribe,
    () => hasPanel(editor),
    () => false,
  );
}
