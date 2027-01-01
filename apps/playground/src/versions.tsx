import "@satrain/styles/satrain.css";
import { build, createMemoryVersionStore, type JSONObject, type VersionStore } from "@satrain/core";
import { Editor, VersionHistory } from "@satrain/react";
import { StrictMode, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { useLook } from "./look-control.tsx";
import { Page } from "./page.tsx";
import { say } from "./words.ts";

/** A page and what it was before (`?locale=ar`, `?theme=dark`); `?none` begins without a history. */
const { doc, h, p, ul, text, marks } = build;
const line = (en: string, ar: string): JSONObject => p(text(say(en, ar)));
/** Names a block, so that the history knows it again in every version. */
const as = (id: string, block: JSONObject): JSONObject => ({
  ...block,
  attrs: { ...(block["attrs"] as JSONObject | undefined), id },
});

const TITLE = as("title0000000", h(1, text(say("The street market is back", "عودة سوق الحي"))));
const WHEN = as(
  "when00000000",
  p(
    text(say("Saturday, March 14, ", "السبت 14 مارس، ")),
    text(say("from 4:00 to 9:00 in the evening", "من 4:00 إلى 9:00 مساء"), marks.bold()),
    text(say(". Bread, books, plants and the good coffee.", ". خبز وكتب ونباتات، والقهوة الطيبة.")),
  ),
);
const CARS = as(
  "cars00000000",
  line(
    "We close the small road at noon. The school lets us use its yard, so please move your cars there before then.",
    "نغلق الشارع الصغير عند الظهر. فتحت لنا المدرسة ساحتها، فانقلوا سياراتكم إليها قبل ذلك.",
  ),
);
const NEED = as("need00000000", h(2, text(say("What we still need", "ما ينقصنا"))));
const LIST = as(
  "list00000000",
  ul(
    [line("Four long tables", "أربع طاولات طويلة")],
    [line("Lamps for the last hour", "مصابيح للساعة الأخيرة")],
    [line("Somebody who can fix a bicycle", "من يصلح دراجة")],
  ),
);
const END = as(
  "end000000000",
  line(
    "Write to Huda if you can bring something. See you there.",
    "راسلوا هدى إن كان عندكم ما تحضرونه. نلتقي هناك.",
  ),
);
const NOW = doc(TITLE, WHEN, CARS, NEED, LIST, END);

const minute = 60_000;
const day = 24 * 60 * minute;
/** Newest last, as they were saved. */
const BEFORE: readonly {
  readonly ago: number;
  readonly by: string;
  readonly label?: string;
  readonly json: JSONObject;
}[] = [
  {
    ago: 2 * day + 95 * minute,
    by: "huda",
    label: say("First draft", "المسودة الأولى"),
    json: doc(
      as("title0000000", h(1, text(say("Street market", "سوق الحي")))),
      as("when00000000", line("In two weeks, in the evening.", "بعد أسبوعين، مساء.")),
      END,
    ),
  },
  {
    ago: day + 40 * minute,
    by: "omar",
    json: doc(
      TITLE,
      as(
        "when00000000",
        line(
          "Saturday, March 14, in the evening. Bread, books and plants.",
          "السبت 14 مارس مساء. خبز وكتب ونباتات.",
        ),
      ),
      as("cars00000000", line("We close the small road at noon.", "نغلق الشارع الصغير عند الظهر.")),
      END,
    ),
  },
  {
    ago: 3 * 60 * minute,
    by: "huda",
    label: say("With the list", "مع القائمة"),
    json: doc(
      TITLE,
      WHEN,
      as("cars00000000", line("We close the small road at noon.", "نغلق الشارع الصغير عند الظهر.")),
      NEED,
      as(
        "list00000000",
        ul([line("Four long tables", "أربع طاولات طويلة")], [line("Lamps", "مصابيح")]),
      ),
      END,
    ),
  },
];

function historyOf(): VersionStore {
  let time = Date.now();
  const store = createMemoryVersionStore({ clock: () => time });
  if (!new URLSearchParams(location.search).has("none"))
    for (const { ago, by, label = null, json } of BEFORE) {
      time = Date.now() - ago;
      void store.save({ json, label, authorId: by });
    }
  return {
    ...store,
    save: (input) => {
      time = Date.now();
      return store.save(input);
    },
  };
}
const PEOPLE: Readonly<Record<string, string>> = {
  ada: say("Ada", "آدا"),
  huda: say("Huda", "هدى"),
  omar: say("Omar", "عمر"),
};

function App(): React.JSX.Element {
  const look = useLook();
  const store = useMemo(historyOf, []);
  return (
    <Page title={say("Letter to the neighbors", "رسالة إلى الجيران")} look={look}>
      <Editor preset="article" content={NOW} locale={look.locale} theme={look.theme}>
        <VersionHistory
          store={store}
          authorId="ada"
          users={(id) => (PEOPLE[id] ? { name: PEOPLE[id] } : undefined)}
        />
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
