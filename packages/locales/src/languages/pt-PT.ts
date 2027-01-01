// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/pt-PT.json" with { type: "json" };

/** Portuguese (Portugal) (complete; `beta` until natively reviewed). */
export const ptPT: LocaleDefinition = {
  id: "pt-PT",
  dir: "ltr",
  messages,
  status: "beta",
};
