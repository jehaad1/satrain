// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/sk.json" with { type: "json" };

/** Slovak (complete; `beta` until natively reviewed). */
export const sk: LocaleDefinition = {
  id: "sk",
  dir: "ltr",
  messages,
  status: "beta",
};
