// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/sr.json" with { type: "json" };

/** Serbian (complete; `beta` until natively reviewed). */
export const sr: LocaleDefinition = {
  id: "sr",
  dir: "ltr",
  messages,
  status: "beta",
};
