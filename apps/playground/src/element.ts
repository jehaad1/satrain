import type { mountEditor as Mount, SatrainEditorElement } from "@satrain/element";
import { LOCALE, THEME } from "./address.ts";

/**
 * `<satrain-editor>` and `mountEditor` on a plain page. `?host=flat|meyer|loud` adds a page with styles of its own;
 * the page reads the events in `window.__element`.
 */
const params = new URLSearchParams(location.search);
const host = params.get("host");
if (host === "flat") await import("./host-css/preflight-flat.css");
if (host === "meyer") await import("./host-css/meyer-reset.css");
if (host === "loud") await import("./host-css/loud.css");

declare global {
  interface Window {
    __element?: { events: string[]; mountEditor: typeof Mount };
  }
}
const events: string[] = [];
const first: SatrainEditorElement | null = document.body.querySelector("satrain-editor");
for (const type of ["satrain-ready", "satrain-error", "input", "change"])
  first?.addEventListener(type, () => events.push(type));
document.documentElement.lang = LOCALE;
if (THEME && THEME !== "system") document.body.style.colorScheme = THEME;
if (LOCALE === "ar") {
  document.documentElement.dir = "rtl";
  document.title = "رسالة";
  const words = {
    label: "رسالتك",
    save: "حفظ",
    reset: "إعادة ضبط",
    own: "نرد على كل رسالة بخط اليد.",
  } as const;
  for (const [id, said] of Object.entries(words)) {
    const el = document.getElementById(id);
    if (el) el.textContent = said;
  }
  const heading = first?.querySelector("h1");
  if (heading) heading.textContent = "شكرا لكم";
  const line = first?.querySelector("p");
  if (line) line.textContent = "وصل الكتاب يوم الاثنين.";
}
// After the listeners, as a page that puts its own script first.
const { mountEditor } = await import("@satrain/element");
window.__element = { events, mountEditor };

// An app that keeps its rows itself: `?store`.
if (first && params.has("store")) {
  const { memoryDatabaseAdapter } = await import("@satrain/database");
  first.options = { databases: { adapter: memoryDatabaseAdapter() } };
}
