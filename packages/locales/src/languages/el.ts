// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/el.json" with { type: "json" };

/** Greek (complete; `beta` until natively reviewed). */
export const el: LocaleDefinition = {
  id: "el",
  dir: "ltr",
  messages,
  status: "beta",
};
