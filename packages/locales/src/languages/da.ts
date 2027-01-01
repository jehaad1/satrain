// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/da.json" with { type: "json" };

/** Danish (complete; `beta` until natively reviewed). */
export const da: LocaleDefinition = {
  id: "da",
  dir: "ltr",
  messages,
  status: "beta",
};
