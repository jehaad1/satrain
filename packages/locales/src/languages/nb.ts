// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/nb.json" with { type: "json" };

/** Norwegian Bokmål (complete; `beta` until natively reviewed). */
export const nb: LocaleDefinition = {
  id: "nb",
  dir: "ltr",
  messages,
  status: "beta",
};
