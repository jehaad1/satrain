// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/he.json" with { type: "json" };

/** Hebrew (complete; `beta` until natively reviewed). */
export const he: LocaleDefinition = {
  id: "he",
  dir: "rtl",
  messages,
  status: "beta",
};
