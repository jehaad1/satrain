// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/th.json" with { type: "json" };

/** Thai (complete; `beta` until natively reviewed). */
export const th: LocaleDefinition = {
  id: "th",
  dir: "ltr",
  messages,
  status: "beta",
};
