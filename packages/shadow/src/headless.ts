import {
  createEditor,
  type EditorOptions,
  EN_FIRST,
  FIRST_LOCALES,
  findLocale,
  type LocaleDefinition,
} from "@satrain/core/lean";
import { chat, comment, inline, mini } from "@satrain/core/profiles";
import { getOwner, onCleanup, onMount, useRenderEffect } from "@shadow-js/core";
import { handleError } from "@shadow-js/core/extend";
import { element } from "@shadow-js/web";
import { type EditorRef, type Live, value } from "./shared.ts";

export type { EditorRef } from "./shared.ts";
export { useEditorState } from "./state.ts";

/** Options of the small editing surface. The preset chooses the lean feature catalogue. */
export interface HeadlessProps
  extends Omit<EditorOptions, "preset" | "catalogue" | "element" | "content" | "mode" | "locale"> {
  readonly preset?: "inline" | "mini" | "comment" | "chat";
  readonly mode?: Live<EditorOptions["mode"]>;
  readonly locale?: Live<EditorOptions["locale"]>;
  readonly editor?: EditorRef;
  /** Initial document. A signal is read once. Use editor.setContent() for later changes. */
  readonly content?: Live<EditorOptions["content"]>;
}

function language(locale: EditorOptions["locale"]): LocaleDefinition {
  return typeof locale === "object" ? locale : (findLocale(FIRST_LOCALES, locale) ?? EN_FIRST);
}

/** Mount the core editing surface without menus, toolbars, node views or React. */
export function HeadlessEditor(props: HeadlessProps = {}): unknown {
  return element("div", {
    class: "satrain-root",
    ref(host: HTMLElement) {
      onMount(() => {
        const {
          editor: receive,
          preset = "mini",
          mode,
          locale,
          onReady,
          content,
          ...options
        } = props;
        const owner = getOwner();
        const first = value(content);
        let currentMode = value(mode);
        let currentLocale = value(locale);
        const live = createEditor({
          ...options,
          ...(first === undefined ? {} : { content: first }),
          ...{ inline, mini, chat, comment }[preset],
          mode: currentMode ?? "edit",
          locale: language(currentLocale),
          element: host,
          onError: (error) => (props.onError ? props.onError(error) : handleError(error, owner)),
          onChange: (event) => props.onChange?.(event),
        });
        onCleanup(() => {
          live.destroy();
          receive?.(null);
        });
        useRenderEffect(
          () => value(props.mode),
          (next) => {
            if (currentMode !== next) live.setMode(next ?? "edit");
            currentMode = next;
          },
        );
        useRenderEffect(
          () => value(props.locale),
          (next) => {
            if (currentLocale !== next) live.setLocale(language(next));
            currentLocale = next;
          },
        );
        receive?.(live);
        if (!live.isDestroyed) onReady?.(live);
      });
    },
  });
}
