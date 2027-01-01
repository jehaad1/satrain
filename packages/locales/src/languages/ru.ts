// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/ru.json" with { type: "json" };

/** Russian (complete; `beta` until natively reviewed). */
export const ru: LocaleDefinition = {
  id: "ru",
  dir: "ltr",
  messages,
  status: "beta",
};
