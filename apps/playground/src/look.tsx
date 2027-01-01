import "@satrain/styles/satrain.css";
import type { PresetName, SatrainEditor } from "@satrain/core";
import { Editor } from "@satrain/react";
import { StrictMode, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { LOCALE, THEME } from "./address.ts";
import { lookContent } from "./look-content.ts";

declare global {
  interface Window {
    __look?: SatrainEditor;
  }
}

const query = new URLSearchParams(window.location.search);

/** `<Editor />` as a person gets it with no options set: the page every change to the default look is judged on. */
function Look(): React.JSX.Element {
  const content = useMemo(
    () => (query.has("empty") ? undefined : lookContent((en, ar) => (LOCALE === "ar" ? ar : en))),
    [],
  );
  const preset = query.get("preset") as PresetName | null; // as-ok: a page for people who read this file
  return (
    <Editor
      {...(content ? { content } : {})}
      {...(preset ? { preset } : {})}
      locale={LOCALE}
      {...(THEME ? { theme: THEME } : {})}
      onReady={(editor) => {
        window.__look = editor;
      }}
    />
  );
}

const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <StrictMode>
      <Look />
    </StrictMode>,
  );
