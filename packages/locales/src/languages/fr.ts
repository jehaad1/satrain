// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/fr.json" with { type: "json" };

/** French (complete; `beta` until natively reviewed). */
export const fr: LocaleDefinition = {
  id: "fr",
  dir: "ltr",
  messages,
  status: "beta",
};
