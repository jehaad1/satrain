// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/vi.json" with { type: "json" };

/** Vietnamese (complete; `beta` until natively reviewed). */
export const vi: LocaleDefinition = {
  id: "vi",
  dir: "ltr",
  messages,
  status: "beta",
};
