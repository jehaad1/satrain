// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/ro.json" with { type: "json" };

/** Romanian (complete; `beta` until natively reviewed). */
export const ro: LocaleDefinition = {
  id: "ro",
  dir: "ltr",
  messages,
  status: "beta",
};
