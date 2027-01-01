import type { LocaleDefinition } from "./types.ts";

/**
 * The language of `known` for a tag as a browser or a page gives it: `ar-SA` and `AR_eg` are Arabic, `en-GB` is English.
 * A region keeps its own way to write numbers (`intl`). `undefined` when nobody speaks the language.
 *
 * @example
 * ```ts
 * findLocale(LOCALES, navigator.language) ?? LOCALES.en;
 * ```
 * @since 0.1.0
 */
export function findLocale(
  known: Readonly<Record<string, LocaleDefinition>> | null | undefined,
  tag: string | undefined,
): LocaleDefinition | undefined {
  if (!known || !tag) return undefined;
  if (Object.hasOwn(known, tag)) return known[tag];
  const parts = tag.trim().replaceAll("_", "-").split("-");
  for (let n = parts.length; n > 0; n--) {
    const wanted = parts.slice(0, n).join("-").toLowerCase();
    const id = Object.keys(known).find((key) => key.toLowerCase() === wanted);
    const found = id === undefined ? undefined : known[id];
    if (found) return n === parts.length ? found : { ...found, intl: tagOf(parts, found) };
  }
  const found = kindred(known, tag.trim().replaceAll("_", "-"));
  return found && { ...found, intl: tagOf(parts, found) };
}

/** Tags of one language under another name. */
// module-state-ok: immutable lookup, never mutated
const SAME: Readonly<Record<string, string>> = { no: "nb", nn: "nb" };

/**
 * The same language and script under another tag: `zh-HK` reads Traditional Chinese (`zh-TW`), `zh` Simplified
 * (`zh-CN`), `pt` Brazilian Portuguese, and the rest of the Portuguese-speaking world the European one.
 */
function kindred(
  known: Readonly<Record<string, LocaleDefinition>>,
  tag: string,
): LocaleDefinition | undefined {
  const full = (name: string): Intl.Locale | null => {
    try {
      const at = new Intl.Locale(name);
      return new Intl.Locale(at, { language: SAME[at.language] ?? at.language }).maximize();
    } catch {
      return null; // not a tag
    }
  };
  const wanted = full(tag);
  if (!wanted) return undefined;
  const kin = Object.keys(known).filter((id) => {
    const at = full(id);
    return at?.language === wanted.language && at.script === wanted.script;
  });
  const near = kin.find((id) => full(id)?.region === wanted.region);
  const id = near ?? kin.find((name) => name === "pt-PT") ?? kin[0];
  return id === undefined ? undefined : known[id];
}

/** A tag `Intl` takes, or the language's own when it does not. */
function tagOf(parts: readonly string[], found: LocaleDefinition): string {
  try {
    return Intl.getCanonicalLocales(parts.join("-"))[0] ?? found.id;
  } catch {
    return found.intl ?? found.id;
  }
}
