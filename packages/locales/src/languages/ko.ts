// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/ko.json" with { type: "json" };

/** Korean (complete; `beta` until natively reviewed). */
export const ko: LocaleDefinition = {
  id: "ko",
  dir: "ltr",
  messages,
  status: "beta",
};
