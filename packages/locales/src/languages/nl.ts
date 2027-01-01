// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/nl.json" with { type: "json" };

/** Dutch (complete; `beta` until natively reviewed). */
export const nl: LocaleDefinition = {
  id: "nl",
  dir: "ltr",
  messages,
  status: "beta",
};
