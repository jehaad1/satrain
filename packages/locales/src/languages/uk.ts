// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/uk.json" with { type: "json" };

/** Ukrainian (complete; `beta` until natively reviewed). */
export const uk: LocaleDefinition = {
  id: "uk",
  dir: "ltr",
  messages,
  status: "beta",
};
