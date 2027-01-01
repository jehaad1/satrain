// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/tr.json" with { type: "json" };

/** Turkish (complete; `beta` until natively reviewed). */
export const tr: LocaleDefinition = {
  id: "tr",
  dir: "ltr",
  messages,
  status: "beta",
};
