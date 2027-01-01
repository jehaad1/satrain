// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/lt.json" with { type: "json" };

/** Lithuanian (complete; `beta` until natively reviewed). */
export const lt: LocaleDefinition = {
  id: "lt",
  dir: "ltr",
  messages,
  status: "beta",
};
