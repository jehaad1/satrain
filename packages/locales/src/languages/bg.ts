// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/bg.json" with { type: "json" };

/** Bulgarian (complete; `beta` until natively reviewed). */
export const bg: LocaleDefinition = {
  id: "bg",
  dir: "ltr",
  messages,
  status: "beta",
};
