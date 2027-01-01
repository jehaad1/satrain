// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/ms.json" with { type: "json" };

/** Malay (complete; `beta` until natively reviewed). */
export const ms: LocaleDefinition = {
  id: "ms",
  dir: "ltr",
  messages,
  status: "beta",
};
