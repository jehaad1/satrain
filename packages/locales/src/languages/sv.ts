// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/sv.json" with { type: "json" };

/** Swedish (complete; `beta` until natively reviewed). */
export const sv: LocaleDefinition = {
  id: "sv",
  dir: "ltr",
  messages,
  status: "beta",
};
