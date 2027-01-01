// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/cs.json" with { type: "json" };

/** Czech (complete; `beta` until natively reviewed). */
export const cs: LocaleDefinition = {
  id: "cs",
  dir: "ltr",
  messages,
  status: "beta",
};
