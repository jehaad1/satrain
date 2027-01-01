// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/es.json" with { type: "json" };

/** Spanish (complete; `beta` until natively reviewed). */
export const es: LocaleDefinition = {
  id: "es",
  dir: "ltr",
  messages,
  status: "beta",
};
