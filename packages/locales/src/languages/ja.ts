// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/ja.json" with { type: "json" };

/** Japanese (complete; `beta` until natively reviewed). */
export const ja: LocaleDefinition = {
  id: "ja",
  dir: "ltr",
  messages,
  status: "beta",
};
