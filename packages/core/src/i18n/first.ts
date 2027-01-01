import { arFirst } from "./locales/ar-first.ts";
import { enFirst } from "./locales/en-first.ts";
import type { LocaleDefinition } from "./types.ts";

/**
 * English as an editor starts with it: the fallback of every editor. {@link MORE_MESSAGES} has the rest.
 *
 * @example
 * ```ts
 * editor.setLocale(EN_FIRST);
 * ```
 * @since 0.1.0
 */
export const EN_FIRST: LocaleDefinition = {
  id: "en",
  dir: "ltr",
  messages: enFirst,
  status: "stable",
};

/**
 * The built-in languages with only the messages of an editor's first paint and engine. The words of menus, panels and
 * dialogs are in {@link MORE_MESSAGES}, which an app can load later (`@satrain/react` does).
 *
 * @example
 * ```ts
 * const editor = createEditor({ ...comment, locale: FIRST_LOCALES.ar });
 * editor.t.extend(MORE_MESSAGES); // now `editor.t.t("comment.title")` works too
 * ```
 * @since 0.1.0
 */
export const FIRST_LOCALES: Readonly<Record<string, LocaleDefinition>> = {
  en: EN_FIRST,
  ar: { id: "ar", dir: "rtl", messages: arFirst, status: "beta" },
};
