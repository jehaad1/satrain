import "@satrain/styles/satrain.css";
import { build, type JSONObject, type SatrainEditor } from "@satrain/core";
import { fromDocx, tableToCsv, toDocx } from "@satrain/export";
import { Editor } from "@satrain/react";
import { StrictMode, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Pick, useLook } from "./look-control.tsx";
import { Page, Readout } from "./page.tsx";
import { say } from "./words.ts";

declare global {
  interface Window {
    __satrain?: Record<string, SatrainEditor>;
    __exported?: { bytes: number; losses: string[] };
  }
}

const { doc, p, h, ul, ol, text, marks } = build;
const cell = (type: "tableHeader" | "tableCell", en: string, ar: string): JSONObject => ({
  type,
  content: [p(text(say(en, ar)))],
});
const row = (...content: JSONObject[]): JSONObject => ({ type: "tableRow", content });
const content = doc(
  h(1, text(say("The orchard in autumn", "البستان في الخريف"))),
  p(
    text(
      say(
        "Forty trees, eleven kinds, and one ladder. We pick on two weekends, with ",
        "أربعون شجرة وأحد عشر نوعا وسلم واحد. نقطف في عطلتين، ",
      ),
    ),
    text(say("everybody who has hands", "مع كل من يقدر"), marks.bold()),
    text(say(", and the rest goes to ", "، والباقي يذهب إلى ")),
    text(say("the press in the village", "معصرة القرية"), marks.link("https://example.com")),
    text("."),
  ),
  h(2, text(say("Bring with you", "أحضروا معكم"))),
  ul(
    [p(text(say("Gloves and a hat", "قفازات وقبعة")))],
    [p(text(say("A basket that does not mind", "سلة لا تخاف عليها")))],
  ),
  h(2, text(say("The two weekends", "العطلتان"))),
  ol(
    [p(text(say("October 10, the early apples", "10 أكتوبر، التفاح المبكر")))],
    [p(text(say("October 24, everything else", "24 أكتوبر، كل ما بقي")))],
  ),
  {
    type: "table",
    content: [
      row(
        cell("tableHeader", "Fruit", "الثمرة"),
        cell("tableHeader", "Trees", "الأشجار"),
        cell("tableHeader", "Ready", "وقت النضج"),
      ),
      row(
        cell("tableCell", "Apple", "تفاح"),
        cell("tableCell", "22", "22"),
        cell("tableCell", "October", "أكتوبر"),
      ),
      row(
        cell("tableCell", "Pear", "كمثرى"),
        cell("tableCell", "12", "12"),
        cell("tableCell", "September", "سبتمبر"),
      ),
      row(
        cell("tableCell", "Quince", "سفرجل"),
        cell("tableCell", "6", "6"),
        cell("tableCell", "November", "نوفمبر"),
      ),
    ],
  },
  p(text(say("Lunch is at 1:00, under the big one.", "الغداء 1:00 تحت الشجرة الكبيرة."))),
);
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
function download(name: string, data: string | Uint8Array, type: string): void {
  const blob = new Blob([typeof data === "string" ? data : new Uint8Array(data)], { type });
  const href = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href, download: name }).click();
}

/** A page that leaves as a Word file, as Markdown or as the rows of its table, and comes back from Word. */
function App(): React.JSX.Element {
  const look = useLook();
  const editor = useRef<SatrainEditor | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState("");
  const run = (what: string): void => {
    const e = editor.current;
    if (!e) return;
    if (what === "open") file.current?.click();
    if (what === "docx") {
      const out = toDocx(e.getJSON(), { title: "Orchard" });
      window.__exported = { bytes: out.bytes.length, losses: out.report.losses.map((l) => l.type) };
      download("orchard.docx", out.bytes, DOCX);
    }
    if (what === "md") download("orchard.md", e.getMarkdown().output, "text/markdown");
    const table = (e.getJSON()["content"] as JSONObject[] | undefined)?.find(
      (n) => n["type"] === "table",
    );
    if (what === "csv" && table) download("orchard.csv", tableToCsv(table), "text/csv");
  };
  return (
    <Page
      title={say("Orchard", "البستان")}
      look={look}
      controls={
        <Pick
          label={say("File", "ملف")}
          words={say("File", "ملف")}
          choices={{
            open: say("Open a Word file", "فتح ملف Word"),
            docx: say("Save as Word", "حفظ بصيغة Word"),
            md: say("Save as Markdown", "حفظ بصيغة Markdown"),
            csv: say("Save the table as CSV", "حفظ الجدول بصيغة CSV"),
          }}
          onPick={run}
        />
      }
    >
      <input
        ref={file}
        hidden
        type="file"
        accept=".docx"
        aria-label={say("Word file", "ملف Word")}
        onChange={async (event) => {
          const picked = event.target.files?.[0];
          if (!picked) return;
          const back = await fromDocx(new Uint8Array(await picked.arrayBuffer()));
          editor.current?.setContent(back.json as JSONObject);
          setStatus("opened");
        }}
      />
      <Editor
        preset="document"
        content={content}
        locale={look.locale}
        theme={look.theme}
        statusBar
        onReady={(e) => {
          editor.current = e;
          window.__satrain = { ...window.__satrain, doc: e };
        }}
      />
      <Readout label="status">{status}</Readout>
    </Page>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(
  // as-ok: the page owns #root
  <StrictMode>
    <App />
  </StrictMode>,
);
