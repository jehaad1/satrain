// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/ur.json" with { type: "json" };

/** Urdu (complete; `beta` until natively reviewed). */
export const ur: LocaleDefinition = {
  id: "ur",
  dir: "rtl",
  messages,
  status: "beta",
};
