import type { LocaleDefinition } from "@satrain/core";
import { loadLocale } from "@satrain/locales";
import { useEffect, useState } from "react";

/** What the editor has built in, or makes itself. */
const HERE: readonly string[] = ["en", "ar", "en-XA"];

/** The language of the page for `<Editor locale>`: any of `@satrain/locales` as well (`?locale=fr`), fetched when asked for. */
export function useAnyLocale(locale: string): string | LocaleDefinition {
  const [found, setFound] = useState<LocaleDefinition | null>(null);
  useEffect(() => {
    if (HERE.includes(locale)) return;
    let gone = false;
    void loadLocale(locale).then((l) => gone || setFound(l));
    return () => {
      gone = true;
    };
  }, [locale]);
  if (HERE.includes(locale)) return locale;
  return found ?? "en";
}
