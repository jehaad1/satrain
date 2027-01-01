import "@satrain/styles/satrain.css";
import satrainCss from "virtual:satrain-css-text";
import { build, type JSONObject, type SatrainEditor } from "@satrain/core";
import { Content, Editor } from "@satrain/react";
import { StrictMode, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { LOCALE } from "./address.ts";

/**
 * The places an app puts an editor in, one at a time: `?in=page|panel|dialog|frame|shadow|moved|header|hidden|two|saved`.
 * `?rtl` for Arabic. `saved`: the editor, and beside it what it holds as a page without an editor (`&page=rtl` sets the
 * direction of the page alone).
 */
const params = new URLSearchParams(location.search);
const place = params.get("in") ?? "page";
const rtl = LOCALE === "ar";
declare global {
  interface Window {
    __satrain?: Record<string, SatrainEditor>;
    /** The app takes everything away at once, whatever somebody is doing. */
    __leave?: () => void;
    /** `?in=saved`: show this as the saved page. */
    __saved?: (json: JSONObject) => void;
  }
}
const { p, h, ul, tasks, text, node, doc } = build;
const cell = (value: string) => node("tableCell", {}, p(text(value)));
const LINE = rtl
  ? "السوق يفتح باكرا، والطريق إليه أجمل ما في الصباح إن مشينا بجانب البحر."
  : "The market opens early, and the way there along the sea is the best of the morning.";
const content = doc(
  h(1, text(rtl ? "رحلة" : "A trip")),
  p(text(rtl ? "السطر الأول من النص هنا." : "The first line of the text is here.")),
  tasks([true, text("Book the hotel")], [false, text("Rent a car")]),
  node(
    "table",
    {},
    node("tableRow", {}, cell("Opera"), cell("8:30")),
    node("tableRow", {}, cell("Fort"), cell("8:00")),
  ),
  ul([p(text("Fish market"))], [p(text("Old fort"))]),
  ...Array.from({ length: 14 }, (_, i) => p(text(`${i + 1}. ${LINE}`))),
  p(text("The last line.")),
);

function One({ name = "doc" }: { readonly name?: string }): React.JSX.Element {
  return (
    <Editor
      content={content}
      {...(rtl ? { locale: "ar" } : {})}
      {...(place === "shadow" ? { shadow: { styles: [satrainCss] } } : {})}
      onReady={(e) => {
        window.__satrain = { ...window.__satrain, [name]: e };
      }}
    />
  );
}

/** A dialog of the browser itself: it is above everything, and `Esc` closes it. */
function InDialog(): React.JSX.Element {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref}
      id="host"
      style={{ inlineSize: "min(640px, 92vw)", blockSize: "70vh", overflow: "auto" }}
    >
      <One />
    </dialog>
  );
}

/**
 * What is written and what is saved, side by side in the same width, or one of them alone in the window
 * (`&only=editor`, `&only=saved`; `window.__saved(json)` gives the page something else to show).
 */
function Saved(): React.JSX.Element {
  const [json, setJson] = useState<JSONObject>(content);
  const dir = params.get("page") === "rtl" ? "rtl" : "ltr";
  const only = params.get("only");
  window.__saved = setJson;
  return (
    <div
      id="host"
      dir="ltr"
      style={
        only
          ? { paddingBlock: 40 }
          : { display: "grid", gridTemplateColumns: "560px 560px", gap: 40, padding: 40 }
      }
    >
      {only !== "saved" && (
        <Editor
          content={content}
          dir={dir}
          blocks={false}
          mobileToolbar={false}
          change={{ idleMs: 0, maxWaitMs: 50 }}
          onChange={(change) => setJson(change.getJSON())}
          onReady={(e) => {
            window.__satrain = { ...window.__satrain, doc: e };
          }}
        />
      )}
      {only !== "editor" && (
        <div id="saved" style={{ maxWidth: 720, marginInline: "auto", paddingInline: 36 }}>
          <Content content={json} scale="page" dir={dir} />
        </div>
      )}
    </div>
  );
}

function Hidden(): React.JSX.Element {
  const [shown, setShown] = useState(false);
  return (
    <>
      <button type="button" id="show" onClick={() => setShown(!shown)}>
        Show
      </button>
      <div id="host" style={{ display: shown ? "block" : "none" }}>
        <One />
      </div>
    </>
  );
}

const around = <div style={{ blockSize: 260, padding: 24 }}>The page around it.</div>;
const PLACES: Record<string, () => React.JSX.Element> = {
  page: () => <One />,
  panel: () => (
    <div style={{ padding: 24 }}>
      <h2>A panel that scrolls</h2>
      <div id="host" style={{ blockSize: 420, overflow: "auto", border: "1px solid #8888" }}>
        <One />
      </div>
      <div style={{ blockSize: 900 }} />
    </div>
  ),
  dialog: InDialog,
  frame: () => (
    <>
      {around}
      <iframe
        id="host"
        title="Editor"
        src={`/hosts.html?in=page${rtl ? "&rtl" : ""}`}
        style={{
          inlineSize: "90%",
          blockSize: 480,
          marginInline: "5%",
          border: "1px solid #8888",
          boxSizing: "border-box",
        }}
      />
      {around}
    </>
  ),
  shadow: () => (
    <div id="host">
      {around}
      <One />
    </div>
  ),
  moved: () => (
    <div
      id="host"
      style={{
        transform: "translate(30px, 40px) scale(0.9)",
        transformOrigin: "0 0",
        inlineSize: "88vw",
      }}
    >
      <One />
    </div>
  ),
  header: () => (
    <>
      <header
        id="bar"
        style={{
          position: "sticky",
          insetBlockStart: 0,
          blockSize: 64,
          zIndex: 10,
          background: "Canvas",
          borderBlockEnd: "1px solid #8888",
        }}
      >
        The app
      </header>
      <div id="host" style={{ maxInlineSize: 760, marginInline: "auto" }}>
        <One />
      </div>
    </>
  ),
  hidden: Hidden,
  saved: Saved,
  two: () => (
    <div id="host" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
      <One />
      <One name="other" />
    </div>
  ),
};

document.documentElement.dir = rtl ? "rtl" : "ltr";
document.body.style.margin = "0";
const root = document.getElementById("root");
const Place = PLACES[place];
if (root && Place) {
  const app = createRoot(root);
  window.__leave = () => app.unmount();
  app.render(
    <StrictMode>
      <Place />
    </StrictMode>,
  );
}
