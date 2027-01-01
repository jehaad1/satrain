// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/pl.json" with { type: "json" };

/** Polish (complete; `beta` until natively reviewed). */
export const pl: LocaleDefinition = {
  id: "pl",
  dir: "ltr",
  messages,
  status: "beta",
};
