import type { LocaleDefinition } from "@satrain/core";
import { FIRST_LOCALES, findLocale } from "@satrain/core";
import { LOCALE_LIST } from "./list.ts";
import { LOADERS } from "./loaders.ts";

export { LOCALE_LIST, type LocaleInfo } from "./list.ts";

/**
 * The language for a tag, fetched when it is asked for: `"fr"`, `"fr-CA"` (French, with Canadian numbers and dates),
 * `"zh-HK"` (Traditional Chinese), or what the browser says. A tag of a language that is not here gives English.
 *
 * @example
 * ```ts
 * import { loadLocale } from "@satrain/locales";
 *
 * editor.setLocale(await loadLocale(navigator.language));
 * ```
 * @since 0.1.0
 */
export async function loadLocale(tag: string): Promise<LocaleDefinition> {
  // The same rules as everywhere in the editor, on names alone.
  const names = Object.fromEntries(
    LOCALE_LIST.map(({ id, dir }) => [id, { id, dir, messages: {} } satisfies LocaleDefinition]),
  );
  const found = findLocale(names, tag);
  const id = found?.id ?? "en";
  const load = LOADERS[id];
  const whole = load ? await load() : FIRST_LOCALES[id];
  if (!whole) throw new Error(`@satrain/locales has no words for "${id}".`); // every name of the list has a file (tested)
  return found?.intl ? { ...whole, intl: found.intl } : whole;
}
