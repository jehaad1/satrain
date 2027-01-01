// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/de.json" with { type: "json" };

/** German (complete; `beta` until natively reviewed). */
export const de: LocaleDefinition = {
  id: "de",
  dir: "ltr",
  messages,
  status: "beta",
};
