import { arPlaceholder } from "../../i18n/locales/ar-first.ts";
import { enFirst } from "../../i18n/locales/en-first.ts";
import type { Translator } from "../../i18n/translator.ts";
import {
  Decoration,
  DecorationSet,
  KernelExtensionBuilder,
  Plugin,
  PluginKey,
  type ResolvedPos,
} from "../../kernel/index.ts";
import { defineFeature, type FeatureDefinition } from "../../registry/types.ts";
import { triggerKey } from "../behaviors/triggers.ts";

/** Placeholder options. */
export interface PlaceholderOptions {
  /** Shown when the document is empty; a function is asked each time. Empty string = the locale's default (`editor.placeholder`). */
  readonly text: string | (() => string);
  /**
   * Shown on the empty block with the caret, in a document that has more. `"auto"` (the `blocks` preset) names an empty
   * heading and says on an empty paragraph that `/` adds blocks. `null` = off.
   */
  readonly blockText: string | null;
  /** Hide the placeholder when the editor is read-only (default true). */
  readonly onlyWhenEditable: boolean;
}

const key = new PluginKey("satrainPlaceholder");

// module-state-ok: immutable defaults
const DEFAULTS: PlaceholderOptions = { text: "", blockText: null, onlyWhenEditable: true };

/** What an empty block says by itself: its name for a heading, the way to more blocks for a paragraph with room for it. */
function autoText($from: ResolvedPos, t: Translator): string | null {
  const { type, attrs } = $from.parent;
  if (type.name === "heading") return t.t("block.heading", { level: Number(attrs["level"]) });
  const holder = $from.node(-1).type.name;
  return type.name === "paragraph" && !/Item$|Cell$|Header$|quote$/.test(holder)
    ? t.t("editor.blockPlaceholder")
    : null;
}

/** An unchanged built-in hint can teach the slash shortcut. The host's own words take precedence. */
function emptyText(t: Translator, { text, blockText }: Readonly<PlaceholderOptions>): string {
  const given = typeof text === "function" ? text() : text;
  if (given) return given;
  const hint = t.t("editor.placeholder");
  const builtIn =
    t.locale === "ar"
      ? arPlaceholder
      : t.locale === "en"
        ? enFirst["editor.placeholder"]
        : undefined;
  return blockText === "auto" && hint === builtIn ? t.t("editor.blockPlaceholder") : hint;
}

/** Empty-state hints rendered as decorations (the document is never modified). */
export const placeholder: FeatureDefinition<"placeholder", PlaceholderOptions> =
  /* @__PURE__ */ defineFeature({
    id: "placeholder",
    group: "behavior",
    options: DEFAULTS,
    extensions: (ctx) => [
      KernelExtensionBuilder.create({
        name: "satrainPlaceholder",
        addProseMirrorPlugins() {
          const editor = this.editor;
          return [
            new Plugin({
              key,
              props: {
                decorations(state) {
                  if (ctx.options.onlyWhenEditable && !editor.isEditable) return null;
                  const { doc, selection } = state;
                  const { blockText } = ctx.options;
                  const says = (from: number, to: number, text: string, look = "is-editor-empty") =>
                    DecorationSet.create(doc, [
                      Decoration.node(from, to, { class: look, "data-placeholder": text }),
                    ]);
                  const first = doc.firstChild;
                  if (doc.childCount === 1 && first?.isTextblock && first.content.size === 0)
                    return says(0, first.nodeSize, emptyText(ctx.t, ctx.options));
                  const { $from } = selection;
                  // `/` with nothing after it yet: what comes next searches the list (EC-MOB-15).
                  const typed = triggerKey.getState(state);
                  if (typed?.trigger === "/" && !typed.query && typed.to === $from.end())
                    return says(
                      $from.before(),
                      $from.after(),
                      ctx.t.t("slash.typing"),
                      "is-searching",
                    );
                  if (!blockText || !selection.empty || $from.parent.content.size > 0) return null;
                  if (!$from.parent.isTextblock || $from.parent.type.name === "toggleSummary")
                    return null;
                  const text = blockText === "auto" ? autoText($from, ctx.t) : blockText;
                  return text
                    ? says($from.before(), $from.after(), text, "is-editor-empty is-block-empty")
                    : null;
                },
              },
            }),
          ];
        },
      }),
    ],
  });
