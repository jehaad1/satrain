// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/fa.json" with { type: "json" };

/** Persian (complete; `beta` until natively reviewed). */
export const fa: LocaleDefinition = {
  id: "fa",
  dir: "rtl",
  messages,
  status: "beta",
};
