import type { LocaleDefinition } from "../i18n/index.ts";
import type { Translator } from "../i18n/translator.ts";
import type { ProseNode } from "../kernel/index.ts";
import { LARGE_DOC_BLOCKS } from "./change-source.ts";
import type { GuardState } from "./mode-guard.ts";
import type { EditorOptions } from "./types.ts";

/** Inputs of {@link createViewAttributes}. */
export interface ViewAttributeInputs {
  readonly options: EditorOptions;
  readonly guard: GuardState;
  readonly t: Translator;
  readonly locale: () => LocaleDefinition;
}

/** The contenteditable's attributes (re-evaluated on every view update) and what decides its direction. */
export function createViewAttributes(i: ViewAttributeInputs): ((state: {
  doc: ProseNode;
}) => Record<string, string>) & {
  /** The direction of a document: its own, or the one of the editor. */
  readonly dirOf: (docDir: unknown) => "ltr" | "rtl";
} {
  const { options, guard, t, locale } = i;
  const dirOf = (docDir: unknown): "ltr" | "rtl" =>
    [docDir, options.dir].find((dir) => dir === "ltr" || dir === "rtl") ?? locale().dir;
  const attributes = (state: { doc: ProseNode }): Record<string, string> => ({
    ...(options.attributes ?? {}),
    class: ["satrain-prose", options.attributes?.["class"]].filter(Boolean).join(" "),
    role: "textbox",
    "aria-multiline": "true",
    "aria-label": options.ariaLabel ?? t.t("editor.label"),
    "aria-readonly": String(
      guard.mode === "readOnly" || guard.mode === "locked" || guard.mode === "commentOnly",
    ),
    ...(guard.mode === "commentOnly" ? { tabindex: options.attributes?.["tabindex"] ?? "0" } : {}),
    "data-satrain-mode": guard.mode,
    // Large-document mode (docs/internals/performance.md §3.1): above this many top-level blocks, blocks are laid out in isolation.
    ...(state.doc.childCount > LARGE_DOC_BLOCKS ? { "data-large": "" } : {}),
    dir: dirOf(state.doc.attrs["dir"]),
    lang: locale().id,
  });
  return Object.assign(attributes, { dirOf });
}
