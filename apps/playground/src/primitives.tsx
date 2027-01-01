import "@satrain/styles/satrain.css";
import { Editor, formatShortcut, Sheet, Tooltip } from "@satrain/react";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { useLook } from "./look-control.tsx";
import { Page } from "./page.tsx";
import { say } from "./words.ts";

const KINDS = [
  say("Paragraph", "فقرة"),
  say("Heading", "عنوان"),
  say("Quote", "اقتباس"),
  say("Table", "جدول"),
];

function Demo(): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState("");
  return (
    <div className="pg-row">
      <Tooltip label={say("Bold", "عريض")} shortcut={formatShortcut("Mod-b")}>
        <button type="button" className="satrain-btn">
          B
        </button>
      </Tooltip>
      <Tooltip label={say("Italic", "مائل")}>
        <button type="button" className="satrain-btn">
          I
        </button>
      </Tooltip>
      <button type="button" className="satrain-btn" onClick={() => setOpen(true)}>
        {say("Open sheet", "فتح اللوحة")}
      </button>
      <output aria-label={say("Picked", "المختار")}>{picked}</output>
      <Sheet open={open} label={say("Insert block", "إضافة كتلة")} onClose={() => setOpen(false)}>
        <ul className="pg-list">
          {KINDS.map((name) => (
            <li key={name}>
              <button
                type="button"
                className="satrain-btn"
                onClick={() => {
                  setPicked(name);
                  setOpen(false);
                }}
              >
                {name}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}

/** Parts of the kit on their own: a tooltip and a sheet. */
function App(): React.JSX.Element {
  const look = useLook();
  return (
    <Page title={say("Tooltip and sheet", "تلميح ولوحة")} look={look} parts>
      <Editor preset="comment" locale={look.locale} theme={look.theme} toolbar={false}>
        <Demo />
      </Editor>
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
