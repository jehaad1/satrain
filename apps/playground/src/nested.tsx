import "@satrain/styles/satrain.css";
import { build, type JSONObject } from "@satrain/core";
import { NestedEditorView, useNestedEditor } from "@satrain/react";
import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { useLook } from "./look-control.tsx";
import { Page, Readout } from "./page.tsx";
import { say } from "./words.ts";

const params = new URLSearchParams(location.search);
const NOTES = {
  intent: say("The spare key is under the blue pot.", "المفتاح الاحتياطي تحت الأصيص الأزرق."),
  eager: say("Call Huda.", "اتصل بهدى."),
  visible: say("The plants get water on Friday.", "تسقى النباتات يوم الجمعة."),
};
const note = (text: string): JSONObject => build.doc(build.p(build.text(text)));

function Frame({
  name,
  lazy,
  log,
  locale,
}: {
  locale: string;
  name: keyof typeof NOTES;
  lazy: "visible" | "intent" | "eager";
  log: (line: string) => void;
}): React.JSX.Element {
  const [value, setValue] = useState<JSONObject>(() => note(NOTES[name]));
  const nested = useNestedEditor({
    preset: "comment",
    value,
    lazy,
    locale,
    onChange: (json) => {
      setValue(json);
      log(`${name}:change`);
    },
    onExit: (where) => log(`${name}:exit:${where}`),
  });
  useEffect(() => {
    if (params.has("diagnostics") && nested.editor) {
      window.__satrain = { ...window.__satrain, [name]: nested.editor };
    }
  }, [name, nested.editor]);
  return (
    <section aria-label={`Frame ${name}`}>
      <NestedEditorView nested={nested} label={`Note ${name}`} />
    </section>
  );
}

/** Notes on one page, each an editor of its own: one opens at a press, one is open, one when it comes near (`?far`). */
function App(): React.JSX.Element {
  const look = useLook();
  const { locale } = look;
  const [lines, setLines] = useState<readonly string[]>([]);
  const log = (line: string): void => setLines((l) => [...l, line]);
  return (
    <Page title={say("Notes for the house", "ملاحظات البيت")} look={look} parts>
      <div className="pg-notes">
        <Frame name="intent" lazy="intent" log={log} locale={locale} />
        <Frame name="eager" lazy="eager" log={log} locale={locale} />
        {params.has("far") ? (
          <div style={{ blockSize: "3000px", gridColumn: "1 / -1" }} aria-hidden="true" />
        ) : null}
        <Frame name="visible" lazy="visible" log={log} locale={locale} />
      </div>
      <Readout label="Log">{lines.join(" ")}</Readout>
    </Page>
  );
}

const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
