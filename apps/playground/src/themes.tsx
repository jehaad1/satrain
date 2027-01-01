import "@satrain/styles/satrain.css";
import { Editor } from "@satrain/react";
import { StrictMode, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { LOCALE, THEME } from "./address.ts";
import { lookContent } from "./look-content.ts";
import { say } from "./words.ts";
import "./themes.css";

/** The page of the default look in three strongly different themes of a host's own (`?theme=press|studio|garden`). */
const THEMES: Readonly<Record<string, { readonly name: string; readonly theme: string }>> = {
  press: { name: say("Press", "مطبعة"), theme: "press" },
  // "dark" beside the name: what the theme does not set comes from the dark colors.
  studio: { name: say("Studio", "استوديو"), theme: "studio dark" },
  garden: { name: say("Garden", "حديقة"), theme: "garden" },
};
const query = new URLSearchParams(window.location.search);
const id = query.get("theme") ?? "press";
const theme = THEMES[id]?.theme ?? THEME ?? "light";
const lang = LOCALE;
document.documentElement.lang = lang;
document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";

function Themes(): React.JSX.Element {
  const content = useMemo(() => lookContent(say), []);
  return (
    <main className="th">
      <Editor
        content={content}
        theme={theme}
        locale={lang}
        onReady={(editor) => {
          window.__look = editor;
        }}
      />
      <nav className="th-switch" aria-label={say("Theme", "المظهر")}>
        {Object.entries(THEMES).map(([key, { name }]) => (
          <a
            key={key}
            href={`?theme=${key}&lang=${lang}`}
            {...(key === id ? { "aria-current": "page" } : {})}
          >
            {name}
          </a>
        ))}
      </nav>
    </main>
  );
}

const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <StrictMode>
      <Themes />
    </StrictMode>,
  );
