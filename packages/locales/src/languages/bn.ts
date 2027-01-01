// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/bn.json" with { type: "json" };

/** Bangla (complete; `beta` until natively reviewed). */
export const bn: LocaleDefinition = {
  id: "bn",
  dir: "ltr",
  messages,
  status: "beta",
};
