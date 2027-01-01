// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/it.json" with { type: "json" };

/** Italian (complete; `beta` until natively reviewed). */
export const it: LocaleDefinition = {
  id: "it",
  dir: "ltr",
  messages,
  status: "beta",
};
