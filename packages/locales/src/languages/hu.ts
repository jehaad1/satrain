// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/hu.json" with { type: "json" };

/** Hungarian (complete; `beta` until natively reviewed). */
export const hu: LocaleDefinition = {
  id: "hu",
  dir: "ltr",
  messages,
  status: "beta",
};
