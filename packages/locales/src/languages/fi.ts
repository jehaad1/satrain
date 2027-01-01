// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/fi.json" with { type: "json" };

/** Finnish (complete; `beta` until natively reviewed). */
export const fi: LocaleDefinition = {
  id: "fi",
  dir: "ltr",
  messages,
  status: "beta",
};
