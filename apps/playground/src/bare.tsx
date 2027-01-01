import { build, type JSONObject, LOCALES, pseudoLocale, type SatrainEditor } from "@satrain/core";
import { DatabaseBlocks } from "@satrain/database";
import { Editor } from "@satrain/react";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";

declare global {
  interface Window {
    __satrain?: Record<string, SatrainEditor>;
    __speak?: (locale: string) => void;
  }
}

const { p, h, ul, ol, tasks, quote, code, hr, text, marks, doc, node } = build;
const cell = (value: string, header = false): JSONObject =>
  node(header ? "tableHeader" : "tableCell", {}, p(text(value)));
const row = (values: readonly string[], header = false): JSONObject =>
  node("tableRow", {}, ...values.map((v) => cell(v, header)));

/** Every common block once, for looking and touching. `?full`. */
const FULL = doc(
  h(1, text("Weekend in Muscat")),
  p(
    text("A plan for "),
    text("two days", marks.bold()),
    text(" by the sea, with "),
    text("a link", marks.link("https://example.com/")),
    text(" and "),
    text("code", marks.code()),
    text("."),
  ),
  tasks([true, text("Book the hotel")], [false, text("Rent a car")], [false, text("شراء التذاكر")]),
  h(2, text("Saturday")),
  p(text("نبدأ الصباح في سوق مطرح ثم نمشي على الكورنيش حتى الغروب.")),
  ul([p(text("Fish market")), ul([p(text("Go before 7:00 AM"))])], [p(text("Old fort"))]),
  node("callout", { variant: "tip" }, p(text("Bring water. It is warm even in winter."))),
  node("toggle", {}, node("toggleSummary", {}, text("What to pack")), {
    type: "toggleContent",
    content: [p(text("A hat, sunscreen and good shoes."))],
  }),
  node(
    "table",
    {},
    row(["Place", "Opens", "Price"], true),
    row(["Opera House", "8:30 AM", "3 OMR"]),
    row(["Mutrah Fort", "8:00 AM", "Free"]),
  ),
  node("image", { src: "/road.svg", alt: "Mountains" }),
  ol([p(text("Wake up"))], [p(text("Drive to Nizwa"))]),
  quote(p(text("Travel slowly."))),
  code("ts", "const days = 2;\nconst nights = days - 1;"),
  hr(),
  h(3, text("Notes")),
  ...Array.from({ length: 8 }, (_, i) =>
    p(
      text(
        `Note ${i + 1}. A longer line of text that wraps on a phone and gives the page some height.`,
      ),
    ),
  ),
);

/** The same page written in Arabic. `?full&ar=doc`. */
const ARABIC = doc(
  h(1, text("نهاية الأسبوع في مسقط")),
  p(text("خطة "), text("ليومين", marks.bold()), text(" قرب البحر.")),
  tasks([true, text("حجز الفندق")], [false, text("استئجار سيارة")], [false, text("شراء التذاكر")]),
  h(2, text("السبت")),
  p(text("نبدأ الصباح في سوق مطرح ثم نمشي على الكورنيش حتى الغروب.")),
  ul([p(text("سوق السمك")), ul([p(text("قبل 7:00 صباحا"))])], [p(text("القلعة القديمة"))]),
  node("callout", { variant: "tip" }, p(text("خذ معك ماء. الجو دافئ حتى في الشتاء."))),
  node(
    "table",
    {},
    row(["المكان", "يفتح", "السعر"], true),
    row(["دار الأوبرا", "8:30 ص", "3 ر.ع"]),
    row(["قلعة مطرح", "8:00 ص", "مجانا"]),
  ),
  node("image", { src: "/road.svg", alt: "جبال" }),
  ol([p(text("الاستيقاظ"))], [p(text("الطريق إلى نزوى"))]),
  quote(p(text("سافر على مهل."))),
  ...Array.from({ length: 8 }, () =>
    p(text("سطر طويل يلتف على شاشة الهاتف ويعطي الصفحة بعض الارتفاع.")),
  ),
);

/**
 * What a stranger has after the first five minutes: `<Editor />` on a blank page, with no option and no page style.
 * `?full` fills it, `?ar` and `?dark` change the language and the theme, `?css=flat` takes the sheet without layers,
 * `?db` turns databases on, `?notes` due dates and links to pages.
 */
const params = new URLSearchParams(location.search);
if (params.get("css") === "flat") await import("virtual:satrain-flat.css");
else await import("@satrain/styles/satrain.css");
if (params.has("remote")) {
  // A console for a phone or a simulator that has none (a local helper answers on this port; nothing without it).
  const script = document.createElement("script");
  script.src = "http://127.0.0.1:5516/client.js";
  document.head.append(script);
}
// A dark page around the dark editor, as a host has it.
if (params.has("dark")) document.documentElement.style.colorScheme = "dark";
// The words of English, accented: another language that reads the same way.
const PSEUDO = LOCALES["en"] ? pseudoLocale(LOCALES["en"]) : "en";

/** `window.__speak("ar")` changes the language of the open page, as a language menu of a host does. */
function Page(): React.JSX.Element {
  const [locale, setLocale] = useState(params.has("ar") ? "ar" : "en");
  window.__speak = setLocale;
  return (
    <Editor
      {...(params.has("full") ? { content: params.get("ar") === "doc" ? ARABIC : FULL } : {})}
      locale={locale === "en-XA" ? PSEUDO : locale}
      {...(params.has("hint")
        ? { placeholder: locale === "ar" ? "اكتب فكرتك" : "Write your idea" }
        : {})}
      {...(params.has("dark") ? { theme: "dark" as const } : {})}
      onReady={(e) => {
        window.__satrain = { ...window.__satrain, bare: e };
      }}
      {...(params.has("db") ? { features: { database: true } } : {})}
      {...(params.has("notes") ? { features: { due: true, noteLink: true } } : {})}
    >
      {params.has("db") ? <DatabaseBlocks /> : null}
    </Editor>
  );
}
const container = document.getElementById("root");
if (container)
  createRoot(container).render(
    <StrictMode>
      <Page />
    </StrictMode>,
  );
