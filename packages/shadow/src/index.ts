import type { MountedEditor, MountUpdate } from "@satrain/element/mount";
import { getOwner, onCleanup, onMount, untrack, useRenderEffect } from "@shadow-js/core";
import { handleError } from "@shadow-js/core/extend";
import { element } from "@shadow-js/web";
import { type EditorProps, initial } from "./options.ts";

export { Content, type ContentProps } from "./content.ts";
export type { EditorProps } from "./options.ts";
export type { EditorRef } from "./shared.ts";
export { useEditorState } from "./state.ts";

/** Show the initial document until the full editor is mounted. Dispose with the ShadowJS owner. */
export function Editor(props: EditorProps = {}): unknown {
  const owner = getOwner();
  let disposed = false;
  let mounted: MountedEditor | undefined;
  const pending: Record<string, unknown> = {};
  const options = untrack(() =>
    initial(props, (key, read) => {
      useRenderEffect(read, (next) => {
        if (mounted) {
          const update: MountUpdate = { [key]: next };
          mounted.update(update);
        } else if (next === undefined) delete pending[key];
        else pending[key] = next;
      });
    }),
  );
  const receive = props.editor;
  onCleanup(() => {
    disposed = true;
    if (mounted) {
      mounted.destroy();
      receive?.(null);
    }
  });
  return element("div", {
    ref(host: HTMLElement) {
      onMount(() => {
        const preview = host.firstElementChild;
        void import("@satrain/element/mount")
          .then(({ mountEditor }) => {
            if (disposed) return;
            const { onReady, ...rest } = options;
            const result = mountEditor(host, {
              ...rest,
              ...pending,
              onChange: (event) => props.onChange?.(event),
              onEvent: (name, event) => props.onEvent?.(name, event),
              onError: (error) =>
                props.onError ? props.onError(error) : handleError(error, owner),
              onMount: (editor) => {
                if (disposed) return;
                preview?.remove();
                box?.removeAttribute("hidden");
                try {
                  props.onMount?.(editor);
                } catch (error) {
                  handleError(error, owner);
                }
              },
            });
            const box = host.lastElementChild;
            if (disposed) {
              result.destroy();
              return;
            }
            mounted = result;
            if (preview) box?.setAttribute("hidden", "");
            receive?.(result.editor);
            if (!disposed) onReady?.(result.editor);
          })
          .catch((error: unknown) => {
            if (!disposed) handleError(error, owner);
          });
      });
    },
  });
}
