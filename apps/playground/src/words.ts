import { LOCALE } from "./address.ts";

/** What a demo page says, in the language it was opened in. */
export const say = (en: string, ar: string): string => (LOCALE === "ar" ? ar : en);
