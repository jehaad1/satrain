// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/id.json" with { type: "json" };

/** Indonesian (complete; `beta` until natively reviewed). */
export const id: LocaleDefinition = {
  id: "id",
  dir: "ltr",
  messages,
  status: "beta",
};
