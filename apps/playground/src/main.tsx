import "@satrain/styles/satrain.css";
import type { BookmarkResolver, FeaturesConfig, Uploader } from "@satrain/core";
import {
  type JSONObject,
  LOCALES,
  type PresetName,
  pseudoLocale,
  type SatrainEditor,
  webStorageKeyValue,
} from "@satrain/core";
import { Content, Editor, type FontSources, formatShortcut } from "@satrain/react";
import { StrictMode, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { LOCALE, remember } from "./address.ts";
import { useAnyLocale } from "./any-locale.ts";
import { Pick, useLook } from "./look-control.tsx";
import { MATH, renderMath } from "./math.ts";
import { demoNestedStore, nestedBlocks, noteCard, syncedBlock } from "./nested-demo.ts";
import { Page } from "./page.tsx";

const p = (text: string): JSONObject => ({ type: "paragraph", content: [{ type: "text", text }] });
const h = (level: number, text: string): JSONObject => ({
  type: "heading",
  attrs: { level },
  content: [{ type: "text", text }],
});
const rich = (parts: ReadonlyArray<string | [string, string]>): JSONObject => ({
  type: "paragraph",
  content: parts.map((x) =>
    typeof x === "string"
      ? { type: "text", text: x }
      : { type: "text", text: x[0], marks: [{ type: x[1] }] },
  ),
});

const node = (type: string, attrs: JSONObject, ...content: JSONObject[]): JSONObject => ({
  type,
  attrs,
  content,
});
const ISLAND: JSONObject = {
  type: "island",
  attrs: {
    preset: "comment",
    label: "Embedded note",
    doc: { type: "doc", content: [p("An editor inside the editor.")] },
  },
};
const ARTICLE: JSONObject = {
  type: "doc",
  content: [
    h(1, "Satrain, a calm editor"),
    rich([
      "Nothing stands around the words. The ",
      ["selection toolbar", "bold"],
      " comes when it is needed, ",
      ["/", "code"],
      " brings a block, ",
      [formatShortcut("Mod-k"), "code"],
      " a link, and ",
      [formatShortcut("Mod-f"), "code"],
      " finds what was written.",
    ]),
    { type: "toc" },
    h(2, "Built for every script"),
    p(
      "Text direction follows the content: مرحبا بالعالم in the middle of an English line stays in place.",
    ),
    node(
      "callout",
      { variant: "tip" },
      p("The name is Arabic: a satrain is the person who edits."),
    ),
    {
      type: "bulletList",
      content: [
        { type: "listItem", content: [p("Lossless JSON, HTML and Markdown")] },
        { type: "listItem", content: [p("Accurate positions, even when scaled or scrolled")] },
      ],
    },
    {
      type: "toggle",
      content: [
        { type: "toggleSummary", content: [{ type: "text", text: "A collapsible section" }] },
        { type: "toggleContent", content: [p("Hidden until you open it.")] },
      ],
    },
    { type: "mathBlock", attrs: { latex: "e^{i\\pi} + 1 = 0" } },
    { type: "blockquote", content: [p("Simple things should be simple; hard things possible.")] },
    h(2, "Last section"),
    p("The end."),
  ],
};
/** `?island` adds an embedded editor to the article (kept opt-in: it changes the page layout the other e2e tests measure). */
if (new URLSearchParams(window.location.search).has("island")) {
  const at = (ARTICLE["content"] as JSONObject[]).findIndex((n) => n["type"] === "blockquote");
  (ARTICLE["content"] as JSONObject[]).splice(at, 0, ISLAND);
}
const cell = (text: string, header = false): JSONObject => ({
  type: header ? "tableHeader" : "tableCell",
  content: [p(text)],
});
const tableOf = (rows: readonly (readonly string[])[]): JSONObject => ({
  type: "table",
  content: rows.map((r, i) => ({ type: "tableRow", content: r.map((t) => cell(t, i === 0)) })),
});
/** `?nested` adds custom nested-editor blocks (attr + reference storage) backed by an in-memory store. */
const NESTED = new URLSearchParams(window.location.search).has("nested");
const NESTED_STORE = NESTED ? demoNestedStore() : undefined;
if (NESTED_STORE) window.__nestedDocs = NESTED_STORE.docs;
if (NESTED) {
  const at = (ARTICLE["content"] as JSONObject[]).findIndex((n) => n["type"] === "blockquote");
  (ARTICLE["content"] as JSONObject[]).splice(
    at,
    0,
    ...nestedBlocks({ pick: new URLSearchParams(window.location.search).has("pick") }),
  );
}
/** `?table` adds a table (opt-in for the same reason as `?island`). */
const WITH_TABLE = new URLSearchParams(window.location.search).has("table");
const TABLE_EN = tableOf([
  ["Feature", "Status", "Notes"],
  ["Tables", "Done", "Resize, merge, header row"],
  ["Media", "Next", "Uploads and embeds"],
]);
const TABLE_AR = tableOf([
  ["الميزة", "الحالة", "ملاحظات"],
  ["الجداول", "تم", "تغيير العرض والدمج"],
  ["الوسائط", "التالي", "الرفع والتضمين"],
]);
/** `?grips=off` turns the table grips and "+" handles off (the `table` feature options), for the e2e switch test. */
const PLAIN_TABLE = new URLSearchParams(window.location.search).get("grips") === "off";
/** `?numerals=arab` shows Arabic-Indic digits in ordered-list markers (opt-in: the default page is unchanged). */
const NUMERALS =
  new URLSearchParams(window.location.search).get("numerals") === "arab" ? "arab" : undefined;
if (WITH_TABLE) {
  const at = (ARTICLE["content"] as JSONObject[]).findIndex((n) => n["type"] === "blockquote");
  (ARTICLE["content"] as JSONObject[]).splice(at, 0, TABLE_EN);
}
/** The keys of this computer inside a line that runs the other way. */
const keys = (chord: string): [string, string] => [`\u2066${formatShortcut(chord)}\u2069`, "code"];
const ARABIC: JSONObject = {
  type: "doc",
  content: [
    h(1, "سطرين، كتابة هادئة"),
    rich([
      "لا شيء حول الكلمات. يظهر ",
      ["شريط التنسيق", "bold"],
      " عند الحاجة، ويضيف ",
      ["/", "code"],
      " كتلة، و",
      keys("Mod-k"),
      " رابطا، ويبحث ",
      keys("Mod-f"),
      " في كل ما كتب.",
    ]),
    { type: "toc" },
    h(2, "لكل الخطوط"),
    p("اتجاه السطر من كلماته: Hello, world في وسط سطر عربي تبقى في مكانها."),
    node("callout", { variant: "tip" }, p("المحرر هو من يراجع النص قبل أن ينشر.")),
    {
      type: "bulletList",
      content: [
        { type: "listItem", content: [p("بلا فقد في JSON وHTML وMarkdown")] },
        { type: "listItem", content: [p("مواضع دقيقة في الصفحة الطويلة أيضا")] },
      ],
    },
    {
      type: "toggle",
      content: [
        { type: "toggleSummary", content: [{ type: "text", text: "قسم يطوى" }] },
        { type: "toggleContent", content: [p("ما بداخله يظهر عند فتحه.")] },
      ],
    },
    { type: "mathBlock", attrs: { latex: "e^{i\\pi} + 1 = 0" } },
    ...(WITH_TABLE ? [TABLE_AR] : []),
    // `?nested&pick`: the picker fixture also exists in the Arabic document (RTL screenshots).
    ...(NESTED && new URLSearchParams(window.location.search).has("pick")
      ? [
          {
            type: "noteCard",
            attrs: { doc: { type: "doc", content: [p("بطاقة بمحرر خاص بها.")] }, label: "بطاقة" },
          } as JSONObject,
          { type: "syncedBlock", attrs: { docId: null } } as JSONObject,
        ]
      : []),
    { type: "blockquote", content: [p("السهل يبقى سهلا، والصعب يصبح ممكنا.")] },
    h(2, "القسم الأخير"),
    p("النهاية."),
  ],
};

/** The address chooses the text (`?locale=ar`); the list above the page changes only the language, never the words. */
const SAMPLE = LOCALE === "ar" ? ARABIC : ARTICLE;

const SCALED: JSONObject = {
  type: "doc",
  content: [p("Select me inside a scaled box")],
};
const PRESETS_EN: Readonly<Record<string, string>> = {
  article: "Article",
  blocks: "Blocks",
  document: "Document",
  chat: "Chat",
  comment: "Comment",
  mini: "Mini",
  inline: "Inline",
};
const PRESETS_AR: Readonly<Record<string, string>> = {
  article: "مقال",
  blocks: "كتل",
  document: "مستند",
  chat: "محادثة",
  comment: "تعليق",
  mini: "صغير",
  inline: "سطر",
};
const PRESETS = Object.keys(PRESETS_EN) as readonly PresetName[]; // as-ok: the names above

declare global {
  interface Window {
    __satrain?: Record<string, SatrainEditor>;
    __nestedDocs?: Map<string, { readonly doc: JSONObject; readonly title?: string | null }>;
  }
}
/** `?journal` turns on the write-ahead journal for the main document (used by the recovery e2e). */
/**
 * `?due`: the due feature on a fixed clock (Saturday 5 Dec 2026, 09:00) and a task whose due chip opens the date
 * popover on a click (the popover tests and shots start here).
 */
const DUE = new URLSearchParams(window.location.search).has("due");
const DUE_CONTENT = {
  type: "doc",
  content: [
    {
      type: "taskList",
      content: [
        {
          type: "taskItem",
          attrs: { checked: false },
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "Pay rent " },
                {
                  type: "text",
                  text: "@tomorrow 5:30pm",
                  marks: [{ type: "due", attrs: { date: "2026-12-06T17:30" } }],
                },
                { type: "text", text: " " },
              ],
            },
          ],
        },
      ],
    },
    { type: "paragraph", content: [{ type: "text", text: "Notes" }] },
  ],
};
const JOURNAL = new URLSearchParams(window.location.search).has("journal")
  ? {
      store: webStorageKeyValue(window.localStorage, { prefix: "pg:" }),
      docId: "playground",
      intervalMs: 200,
      minSnapshotMs: 200,
    }
  : undefined;
/**
 * `?media` enables a demo uploader that "uploads" to an in-memory blob URL after a short delay (`?media=fail`
 * fails the first attempt of every file, to exercise retry; `?media=slow` answers with an address the test serves). Real hosts pass a pre-signed R2/S3 uploader.
 */
const MEDIA_MODE = new URLSearchParams(window.location.search).get("media");
const attempts = new Map<string, number>();
const DEMO_UPLOADER: Uploader | undefined =
  MEDIA_MODE !== null
    ? {
        sign: async () => {
          throw new Error("the demo uploader uses a custom transport");
        },
        upload: async ({ file, meta }, progress) => {
          const tries = (attempts.get(meta.key) ?? 0) + 1;
          attempts.set(meta.key, tries);
          for (let i = 1; i <= 4; i++) {
            await new Promise((r) => setTimeout(r, 120));
            progress((meta.size * i) / 4, meta.size);
          }
          if (MEDIA_MODE === "fail" && tries === 1) throw new Error("demo failure");
          return { url: MEDIA_MODE === "slow" ? "/cdn/slow.png" : URL.createObjectURL(file) };
        },
        // `?media=signed`: a stand-in for a private bucket: `https://private.test/x.png` is shown through `/private/x.png?sig=1`.
        ...(MEDIA_MODE === "signed"
          ? {
              resolveUrl: async (src: string) => ({
                url: `${src.replace("https://private.test/", "/private/")}?sig=1`,
                expiresAt: Date.now() + 3_600_000,
              }),
            }
          : {}),
      }
    : undefined;
/**
 * `?fonts` declares a host font for the font menu (`<Editor fonts>`): `brand` is requested from `/fonts/brand.woff2`
 * (the e2e tests serve it) and shows in a serif fallback meanwhile.
 */
const FONTS: FontSources | undefined = new URLSearchParams(window.location.search).has("fonts")
  ? {
      brand: {
        label: "Brand",
        name: "Satrain Brand",
        src: ["/fonts/brand.woff2"],
        fallback: "Georgia, serif",
        descriptors: { sizeAdjust: "98%" },
      },
    }
  : undefined;
/** The switches of the address change single features. */
const FEATURES: FeaturesConfig = {
  ...(MATH ? { math: { render: renderMath } } : {}),
  ...(DUE ? { due: { now: () => new Date(2026, 11, 5, 9, 0) } } : {}),
  ...(PLAIN_TABLE ? { table: { grips: false, addHandles: false } } : {}),
  ...(FONTS ? { fontFamily: { families: ["sans", "serif", "mono", "brand"] } } : {}),
};
/** `?embed` enables a demo bookmark resolver (a real host fetches Open Graph data server-side). */
const DEMO_BOOKMARKS: BookmarkResolver | undefined = new URLSearchParams(
  window.location.search,
).has("embed")
  ? async (url) => {
      await new Promise((r) => setTimeout(r, 150));
      const host = new URL(url).hostname.replace(/^www\./, "");
      return {
        title: `Demo page on ${host}`,
        description: "A cached preview fetched by the host's resolver.",
        siteName: host,
      };
    }
  : undefined;
/** Demo people/pages for the `@` menu (a real host searches its own directory). */
const PEOPLE = ["Ada Lovelace", "Alan Turing", "Grace Hopper", "Linus T", "ليلى أحمد", "عمر خالد"];
const PAGES = ["Roadmap", "Meeting notes", "Design system", "خطة العمل"];
const dir = (names: readonly string[], prefix: string) => ({
  search: async (q: string) =>
    names
      .filter((n) => n.toLowerCase().includes(q.toLowerCase()))
      .map((n) => ({
        id: `${prefix}-${n}`,
        label: n,
        href: `https://example.com/${prefix}/${encodeURIComponent(n)}`,
      })),
});
const DEMO_MENTIONS = { users: dir(PEOPLE, "u"), pages: dir(PAGES, "p") };
/** `?toolbar`: the fixed toolbar, which `blocks` leaves out by default. */
const TOOLBAR = new URLSearchParams(location.search).get("toolbar") !== null;
const register = (name: string) => (e: SatrainEditor) => {
  window.__satrain = { ...window.__satrain, [name]: e };
};

/** `?parts`: a message box, an editor in a scaled box and the page without an editor, under the page. */
const PARTS = new URLSearchParams(location.search).has("parts");
const LANGUAGES = { en: "English", ar: "العربية" };
/** `en-XA` is the pseudo-locale (accented, 35 % longer): a layout probe for hard-coded or truncated words. */
const ALL_LANGUAGES = { ...LANGUAGES, "en-XA": "Ƥšéûðö" };

function App(): React.JSX.Element {
  const look = useLook("light");
  const { locale, theme } = look;
  const [preset, setPreset] = useState<PresetName>(
    PRESETS.find((x) => x === new URLSearchParams(location.search).get("preset")) ?? "blocks",
  );
  const any = useAnyLocale(locale);
  const localeProp = useMemo(
    () => (locale === "en-XA" ? pseudoLocale(LOCALES["en"] as never) : any),
    [locale, any],
  );
  const ar = locale === "ar";
  return (
    <Page
      title={ar ? "سطرين" : "Satrain"}
      look={look}
      languages={LOCALE === "en-XA" || PARTS ? ALL_LANGUAGES : LANGUAGES}
      controls={
        <Pick
          label={ar ? "نوع المحرر" : "Preset"}
          words={(ar ? PRESETS_AR : PRESETS_EN)[preset] ?? preset}
          value={preset}
          choices={ar ? PRESETS_AR : PRESETS_EN}
          onPick={(id) => {
            setPreset(id as PresetName); // as-ok: the ids of the list
            remember("preset", id);
          }}
        />
      }
    >
      <section className="pg-doc" aria-label={ar ? "المستند" : "Document"}>
        <Editor
          key={preset}
          preset={preset}
          locale={localeProp}
          theme={theme}
          content={DUE ? DUE_CONTENT : SAMPLE}
          features={FEATURES}
          statusBar
          {...(TOOLBAR ? { toolbar: true } : {})}
          mentions={DEMO_MENTIONS}
          {...(DEMO_UPLOADER ? { uploader: DEMO_UPLOADER } : {})}
          {...(DEMO_BOOKMARKS ? { bookmarkResolver: DEMO_BOOKMARKS } : {})}
          {...(JOURNAL ? { journal: JOURNAL } : {})}
          {...(NESTED_STORE ? { extend: [noteCard, syncedBlock], nestedStore: NESTED_STORE } : {})}
          {...(FONTS ? { fonts: FONTS } : {})}
          {...(NUMERALS ? { numerals: NUMERALS } : {})}
          onReady={register("doc")}
        />
      </section>
      {PARTS ? (
        <div className="pg-main" data-parts="">
          <section className="pg-section" aria-labelledby="chat-h">
            <h2 id="chat-h">{ar ? "كتابة رسالة" : "Chat composer"}</h2>
            <Editor preset="chat" locale={localeProp} theme={theme} onReady={register("chat")} />
          </section>
          <section className="pg-section" aria-labelledby="scaled-h">
            <h2 id="scaled-h">{ar ? "داخل إطار مصغر" : "Inside a scaled container"}</h2>
            <div
              className="pg-zoomed"
              style={{ transform: "scale(0.9)", transformOrigin: "top left" }}
            >
              <Editor
                preset="mini"
                locale={localeProp}
                theme={theme}
                content={SCALED}
                onReady={register("scaled")}
              />
            </div>
          </section>
          <section className="pg-section" aria-labelledby="static-h">
            <h2 id="static-h">{ar ? "للقراءة فقط" : "Static content"}</h2>
            {/* A second copy of the same document: inert so landmarks (toc) and ids are not announced twice. */}
            <div inert>
              <Content content={SAMPLE} theme={theme} dir={LOCALE === "ar" ? "rtl" : "ltr"} />
            </div>
          </section>
        </div>
      ) : null}
    </Page>
  );
}

const container = document.getElementById("root");
if (container) {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
