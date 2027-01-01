// Written by packages/tools/src/locales.ts from `LOCALE_LIST`.
import type { LocaleDefinition } from "@satrain/core";
import messages from "../messages/zh-CN.json" with { type: "json" };

/** Chinese (Simplified) (complete; `beta` until natively reviewed). */
export const zhCN: LocaleDefinition = {
  id: "zh-CN",
  dir: "ltr",
  messages,
  status: "beta",
};
