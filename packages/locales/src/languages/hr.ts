// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/hr.json" with { type: "json" };

/** Croatian (complete; `beta` until natively reviewed). */
export const hr: LocaleDefinition = {
  id: "hr",
  dir: "ltr",
  messages,
  status: "beta",
};
