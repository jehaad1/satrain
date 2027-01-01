import "@satrain/styles/satrain.css";
import { build } from "@satrain/core";
import { Editor } from "@satrain/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { useLook } from "./look-control.tsx";
import { Page } from "./page.tsx";
import { say } from "./words.ts";

const params = new URLSearchParams(location.search);

/** `?readonly` shows the watermark slot; `?always` shows it while editing too. Images need alt text (`requireAlt`). */
function App(): React.JSX.Element {
  const look = useLook();
  const readonly = params.has("readonly");
  const { doc, h, p, node, text } = build;
  const content = doc(
    h(1, text(say("The new building", "المبنى الجديد"))),
    p(
      text(
        say(
          "We sign on Monday. Until then the address stays between the six of us.",
          "نوقع يوم الاثنين، وحتى ذلك الحين يبقى العنوان بيننا نحن الستة.",
        ),
      ),
    ),
    node("image", { src: "/look.svg" }, text(say("Looking south, in May", "المنظر جنوبا في مايو"))),
    p(text(say("The keys come on June 1.", "نستلم المفاتيح في 1 يونيو."))),
  );
  return (
    <Page title={say("Board papers", "أوراق المجلس")} look={look}>
      <Editor
        preset="blocks"
        content={content}
        locale={look.locale}
        theme={look.theme}
        mode={readonly ? "readOnly" : "edit"}
        statusBar
        features={{ image: { requireAlt: true } }}
        watermark="Confidential: jane@example.com"
        watermarkWhen={params.has("always") ? "always" : "readonly"}
      />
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
