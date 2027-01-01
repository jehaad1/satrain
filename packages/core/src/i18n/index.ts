import { EN_LOCALE } from "./en-locale.ts";
import { ar } from "./locales/ar.ts";
import type { LocaleDefinition } from "./types.ts";

/**
 * Built-in locales by id. The full entries resolve `locale: "ar"` through this table; the lean entries only know `en`
 * (a lean host passes a definition: `locale: LOCALES.ar`).
 */
export const LOCALES: Readonly<
  Record<string, LocaleDefinition> & Record<"en" | "ar", LocaleDefinition>
> = {
  en: EN_LOCALE,
  ar: { id: "ar", dir: "rtl", messages: ar, status: "beta" },
};

export * from "./direction.ts";
export { findLocale } from "./find-locale.ts";
export { EN_FIRST, FIRST_LOCALES } from "./first.ts";
export { MORE_MESSAGES } from "./more.ts";
export { pseudoLocale } from "./pseudo.ts";
export * from "./translator.ts";
export * from "./types.ts";
export { EN_LOCALE };
