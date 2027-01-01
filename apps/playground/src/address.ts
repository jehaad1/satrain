import type { ThemeName } from "@satrain/react";

const params = new URLSearchParams(location.search);

/** The language in the address when the page opened (`?locale=ar`; `?lang=ar`, `?ar` and `?rtl` say the same). */
export const LOCALE: string =
  params.get("locale") ??
  params.get("lang") ??
  (params.has("rtl") || params.has("ar") ? "ar" : "en");

const theme = params.get("theme");
/** The theme in the address (`?theme=dark`), or none. */
export const THEME: ThemeName | undefined =
  theme === "dark" || theme === "light" || theme === "system" ? theme : undefined;

/** Keep a choice in the address, so a page that is loaded again or shared opens the same way. */
export function remember(name: "locale" | "theme" | "preset", value: string): void {
  const url = new URL(location.href);
  url.searchParams.set(name, value);
  history.replaceState(history.state, "", url);
}
