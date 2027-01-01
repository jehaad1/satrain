// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/ca.json" with { type: "json" };

/** Catalan (complete; `beta` until natively reviewed). */
export const ca: LocaleDefinition = {
  id: "ca",
  dir: "ltr",
  messages,
  status: "beta",
};
