// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/pt-BR.json" with { type: "json" };

/** Portuguese (Brazil) (complete; `beta` until natively reviewed). */
export const ptBR: LocaleDefinition = {
  id: "pt-BR",
  dir: "ltr",
  messages,
  status: "beta",
};
