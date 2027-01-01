// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/zh-TW.json" with { type: "json" };

/** Chinese (Traditional) (complete; `beta` until natively reviewed). */
export const zhTW: LocaleDefinition = {
  id: "zh-TW",
  dir: "ltr",
  messages,
  status: "beta",
};
