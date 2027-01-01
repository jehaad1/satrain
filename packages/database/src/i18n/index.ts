import { MORE_MESSAGES, type Translator } from "@satrain/core";
import { arMessages } from "./ar.ts";
import { arMessages as arFormulaMessages } from "./ar-formula.ts";
import { enMessages } from "./en.ts";
import { enMessages as enFormulaMessages } from "./en-formula.ts";

/** Message keys contributed by `@satrain/database` (merged into core's typed `MessageKey`). */
export type DatabaseMessages = {
  readonly [K in keyof typeof enMessages | keyof typeof enFormulaMessages]: string;
};

declare module "@satrain/core" {
  // Declaration merging: `editor.t.t("database.sort")` type-checks wherever this package is installed.
  interface MessageCatalog extends DatabaseMessages {}
}

/** The package's catalogues by locale id (English is also the fallback for every other locale). */
export const DATABASE_MESSAGES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  en: { ...enMessages, ...enFormulaMessages },
  ar: { ...arMessages, ...arFormulaMessages },
};

// module-state-ok: per-translator registration marker; a WeakSet never keeps an editor alive
const registered = new WeakSet<Translator>();

/**
 * Make the database messages available on an editor's translator (idempotent, cheap). The views call it before they
 * translate anything, so hosts never have to; they only need to add a locale: `editor.t.extend({ fr: {...} })`.
 *
 * @since 0.1.0
 */
export function ensureDatabaseMessages(t: Translator): void {
  if (registered.has(t)) return;
  registered.add(t);
  if (!t.has("common.close")) t.extend(MORE_MESSAGES);
  t.extend(DATABASE_MESSAGES);
}
