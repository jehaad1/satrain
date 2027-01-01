// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/hi.json" with { type: "json" };

/** Hindi (complete; `beta` until natively reviewed). */
export const hi: LocaleDefinition = {
  id: "hi",
  dir: "ltr",
  messages,
  status: "beta",
};
