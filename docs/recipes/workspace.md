# A writing workspace in one file

Autosave, a live outline, AI assistant (scripted demo provider; swap in `openRouter({ endpoint })`), command palette (`Ctrl/⌘+Alt+K`), Arabic/RTL and dark mode switches, Word import and export, all in a single component.

* Source of truth: `apps/playground/src/workspace.tsx` (page `/workspace.html` of the playground). **This document embeds that file verbatim**; `packages/tools/tests/docs-content.test.ts` fails if the two drift apart or the file grows past 150 lines.
* Verified by `tests/e2e/workspace.spec.ts` (`EC-REC-01`): autosave + reload, outline, RTL + dark with axe, `.docx` export and import round trip.
* In your app replace `scriptedProvider` with a real provider behind your proxy (`docs/recipes/openrouter-proxy.md`), `localStorage` with your store, and keep everything else.

```tsx
import "@satrain/styles/satrain.css";
import { AIAssistant, scriptedProvider } from "@satrain/ai";
import type { JSONObject, SatrainEditor } from "@satrain/core";
import { fromDocx, toDocx } from "@satrain/export";
import { Editor, IconButton, Menu } from "@satrain/react";
import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";

/** A writing workspace in one file: autosave, outline, AI, Arabic/RTL, themes, Word import/export. */
const KEY = "workspace:doc";
const asked = new URLSearchParams(location.search);
const SEED = {
  en: `# The spring issue
Twelve pages, out on the first of April, and nobody works on a weekend.
## Stories
- The bakery that opens at 4:00 AM
- Why the river is **green** in March
## Still open
- [x] Ask for the cover
- [ ] Two photos of the bridge`,
  ar: `# عدد الربيع
اثنتا عشرة صفحة تصدر أول أبريل، ولا أحد يعمل في العطلة.
## القصص
- المخبز الذي يفتح 4:00 فجرا
- لماذا يبدو النهر **أخضر** في مارس
## ما بقي
- [x] طلب الغلاف
- [ ] صورتان للجسر`,
};
const stored = localStorage.getItem(KEY);
type Block = { type?: string; attrs?: { level?: number }; content?: { text?: string }[] };
const outlineOf = (json: JSONObject): Block[] =>
  ((json["content"] as Block[] | undefined) ?? []).filter((n) => n.type === "heading");

function download(name: string, data: BlobPart, type: string): void {
  const href = URL.createObjectURL(new Blob([data], { type }));
  Object.assign(document.createElement("a"), { href, download: name }).click();
}
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const provider = scriptedProvider([{ text: "A clearer version, in the same voice." }]);

/** The outline has its own column on a wide screen, and is not there on a phone. */
const CSS = `body { margin: 0; }
.workspace { display: grid; grid-template-columns: minmax(0, 1fr); min-height: 100dvh; background: var(--satrain-bg); }
.workspace .bar { display: flex; align-items: center; gap: 2px; padding-block: 8px; padding-inline: 24px 16px; }
.workspace .bar p { flex: 1; margin: 0; } .workspace .bar button { color: inherit; }
.workspace :is(.bar, nav) { color: var(--satrain-fg-muted); font-size: var(--satrain-text-sm); }
.workspace nav li { overflow: hidden; padding-block: 4px; text-overflow: ellipsis; white-space: nowrap; }
.workspace nav { position: sticky; top: 0; align-self: start; padding: 14px 24px; }
@media (width >= 64rem) { .workspace { grid-template-columns: 15rem minmax(0, 1fr); } } @media (width < 64rem) { .workspace nav { display: none; } .workspace .bar { padding-inline: 16px 8px; } }`;

function App(): React.JSX.Element {
  const [outline, setOutline] = useState<Block[]>([]);
  const [saved, setSaved] = useState("");
  const [dark, setDark] = useState(asked.get("theme") === "dark");
  const [ar, setAr] = useState(asked.get("locale") === "ar");
  const [files, setFiles] = useState<HTMLElement | null>(null);
  const importer = useRef<HTMLInputElement>(null);
  const say = (en: string, arabic: string): string => (ar ? arabic : en);
  const run = (what: string, e: SatrainEditor): void => {
    setFiles(null);
    if (what === "open") importer.current?.click();
    else if (what === "docx")
      download("page.docx", new Uint8Array(toDocx(e.getJSON()).bytes), DOCX);
    else download("page.md", e.getMarkdown().output, "text/markdown");
  };
  const bar = (e: SatrainEditor): React.JSX.Element => (
    <div className="bar">
      <p role="status" aria-label="Autosave">
        {saved && `${say("Saved", "تم الحفظ")} ${saved}`}
      </p>
      <IconButton
        icon="file"
        label={say("File", "ملف")}
        aria-haspopup="menu"
        aria-expanded={files !== null}
        onClick={(event) => setFiles(files ? null : event.currentTarget)}
      />
      <Menu
        open={files !== null}
        anchor={files}
        label={say("File", "ملف")}
        itemRole="menuitem"
        items={[
          { id: "open", label: say("Import .docx", "استيراد Word") },
          { id: "docx", label: say("Export .docx", "تصدير Word") },
          { id: "md", label: say("Export .md", "تصدير Markdown") },
        ]}
        onSelect={(what) => run(what, e)}
        onDismiss={() => setFiles(null)}
      />
      <IconButton icon="globe" label={ar ? "English" : "العربية"} onClick={() => setAr(!ar)} />
      <IconButton
        label={dark ? say("Light theme", "المظهر الفاتح") : say("Dark theme", "المظهر الداكن")}
        icon={dark ? "moon" : "sun"}
        onClick={() => setDark(!dark)}
      />
      <input
        ref={importer}
        hidden
        type="file"
        accept=".docx"
        aria-label="Import .docx"
        onChange={async (event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          const { json } = await fromDocx(new Uint8Array(await file.arrayBuffer()));
          e.setContent(json);
        }}
      />
    </div>
  );
  const theme = dark ? "dark" : "light";
  return (
    <main className="satrain-root workspace" data-satrain-theme={theme} dir={ar ? "rtl" : "ltr"}>
      <style>{CSS}</style>
      <nav aria-label={say("Outline", "المحتويات")}>
        <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {outline.map((h, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the outline is a flat, ordered listing
            <li key={i} style={{ paddingInlineStart: ((h.attrs?.level ?? 1) - 1) * 12 }}>
              {h.content?.map((t) => t.text)}
            </li>
          ))}
        </ul>
      </nav>
      <Editor
        preset="document"
        {...(stored
          ? { content: JSON.parse(stored) as JSONObject }
          : { content: SEED[ar ? "ar" : "en"], contentType: "markdown" })}
        onReady={(e) => setOutline(outlineOf(e.getJSON()))}
        locale={ar ? "ar" : "en"}
        theme={theme}
        statusBar
        slots={{ header: bar }}
        onChange={(change) => {
          const json = change.getJSON();
          localStorage.setItem(KEY, JSON.stringify(json));
          setOutline(outlineOf(json));
          setSaved(new Date().toLocaleTimeString("en", { timeStyle: "short" }));
        }}
      >
        <AIAssistant provider={provider} />
      </Editor>
    </main>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(<App />);
```

## What each part does

| Part | What you get |
| --- | --- |
| `<Editor preset="document">` | Both toolbars, the slash menu, block handles, find and replace, the status bar, the command palette and the list of shortcuts |
| `onChange(change)` | Called after a pause. The document is converted only when you call `change.getJSON()` |
| `theme`, `locale` | The same components in dark and in Arabic |
| `<AIAssistant provider>` | Suggestions, changes you see before you keep them, and an agent |
| `toDocx`, `fromDocx` | Word files, from `@satrain/export`. `result.report` lists what could not be kept |
