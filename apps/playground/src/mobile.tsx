import "@satrain/styles/satrain.css";
import { build, createMemoryCommentStore, type SatrainEditor } from "@satrain/core";
import { Editor } from "@satrain/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { useLook } from "./look-control.tsx";
import { Page } from "./page.tsx";
import { say } from "./words.ts";

declare global {
  interface Window {
    __satrain?: Record<string, SatrainEditor>;
  }
}

const params = new URLSearchParams(location.search);
/** Four weeks, one line for each day. */
const DAYS = [
  say(
    "the ferry was late, so we had time for the small harbor and a second coffee.",
    "تأخرت العبارة، فبقي لنا وقت للميناء الصغير وقهوة ثانية.",
  ),
  say(
    "we walked along the wall until it ended, and then a little further.",
    "مشينا بجانب السور حتى انتهى، ثم أبعد قليلا.",
  ),
  say(
    "the woman at the market taught us four words, and we used them all day.",
    "علمتنا البائعة في السوق أربع كلمات، واستعملناها طوال اليوم.",
  ),
  say(
    "rain in the morning, cards and tea, and a very clear evening after it.",
    "مطر في الصباح، وورق لعب وشاي، ثم مساء صاف جدا.",
  ),
  say(
    "nobody had a plan, which turned out to be the best one of the week.",
    "لم يكن عند أحد خطة، وكانت أفضل خطة في الأسبوع.",
  ),
  say(
    "we found the bakery by its smell, two streets behind the church.",
    "عرفنا مكان المخبز من رائحته، خلف الساحة بشارعين.",
  ),
  say(
    "a boat with a blue sail stood still in the bay from noon to six.",
    "قارب بشراع أزرق بقي واقفا في الخليج من الظهر حتى السادسة.",
  ),
  say(
    "the neighbor's cat moved in with us, and we did not object.",
    "انتقلت قطة الجيران إلى بيتنا، ولم نعترض.",
  ),
  say(
    "we climbed to the lighthouse and counted the islands: eleven.",
    "صعدنا إلى المنارة وعددنا الجزر: إحدى عشرة.",
  ),
  say(
    "letters home, written on the steps in the shade.",
    "رسائل إلى الأهل، كتبناها على الدرج في الظل.",
  ),
  say(
    "the bus came an hour late and the driver sang the whole way.",
    "تأخرت الحافلة ساعة، وغنى السائق طوال الطريق.",
  ),
  say(
    "we swam before breakfast, and the water was warmer than the air.",
    "سبحنا قبل الفطور، وكان الماء أدفأ من الهواء.",
  ),
  say(
    "grilled fish, lemon, bread, and nothing else on the table.",
    "سمك مشوي وليمون وخبز، ولا شيء غيرها على الطاولة.",
  ),
  say(
    "the power went out, and the whole street sat outside and talked.",
    "انقطعت الكهرباء، فجلس الشارع كله في الخارج يتحدث.",
  ),
  say("we lost the map and saw twice as much.", "ضاعت الخريطة، فرأينا ضعف ما كنا سنراه."),
  say(
    "a storm out at sea, all light and hardly any sound.",
    "عاصفة بعيدة في البحر، كلها ضوء بلا صوت تقريبا.",
  ),
  say(
    "the museum has three rooms, and one of them is about buttons.",
    "في المتحف ثلاث غرف، وواحدة منها عن الأزرار.",
  ),
  say("we mended the chair with a rope and it holds.", "أصلحنا الكرسي بحبل، وما زال ثابتا."),
  say(
    "figs from the tree by the gate, still warm from the sun.",
    "تين من الشجرة عند الباب، دافئ من الشمس.",
  ),
  say(
    "an old man showed us how to tie the knot, three times.",
    "علمنا رجل كبير كيف نربط العقدة، ثلاث مرات.",
  ),
  say("we read all day and did not leave the terrace.", "قرأنا طوال اليوم ولم نترك الشرفة."),
  say(
    "the market again; this time we knew the right words.",
    "السوق مرة أخرى، وهذه المرة عرفنا الكلمات.",
  ),
  say(
    "low tide, and we walked across to the little island.",
    "انحسر البحر، فمشينا إلى الجزيرة الصغيرة.",
  ),
  say("a wedding in the square, and everybody was invited.", "عرس في الساحة، والكل مدعو."),
  say(
    "we wrote down the recipe for the soup before we forgot it.",
    "كتبنا طريقة الشوربة قبل أن ننساها.",
  ),
  say("the last swim, a long one.", "آخر سباحة، وكانت طويلة."),
  say("we packed slowly and forgot the hats.", "جمعنا أغراضنا على مهل ونسينا القبعات."),
  say(
    "the early ferry home, and the harbor getting smaller.",
    "عبارة الصباح إلى البيت، والميناء يصغر خلفنا.",
  ),
];
const { doc, h, p, tasks, text, node } = build;
const days = DAYS.map((words, i) => p(text(`${say("Day", "اليوم")} ${i + 1}: ${words}`)));
const row = (...cells: readonly string[]) =>
  node("tableRow", {}, ...cells.map((words) => node("tableCell", {}, p(text(words)))));
const content = doc(
  h(1, text(say("Four weeks by the sea", "أربعة أسابيع عند البحر"))),
  p(text(say("Everything we did not want to forget.", "كل ما لا نريد أن ننساه."))),
  tasks(
    [true, text(say("Tickets for the ferry", "تذاكر العبارة"))],
    [false, text(say("A postcard for grandmother", "بطاقة بريدية للجدة"))],
  ),
  node(
    "table",
    {},
    row(say("Ferry", "العبارة"), say("9:15 AM", "9:15 ص")),
    row(say("Market", "السوق"), say("Tuesday", "الثلاثاء")),
  ),
  ...days,
);

/** `?comments`: a comment on the page, in a frame-less editor whose text begins at its edge. */
const store = params.has("comments")
  ? createMemoryCommentStore({ user: { id: "me", name: "Me" } })
  : undefined;

/** Mobile playground: the MobileToolbar forced on (the emulated device is coarse anyway), long document to scroll. */
function App(): React.JSX.Element {
  const look = useLook("light");
  return (
    <Page title={say("Travel notes", "ملاحظات السفر")} look={look}>
      <div className="pg-doc">
        <Editor
          preset="blocks"
          content={content}
          locale={look.locale}
          theme={look.theme}
          mobileToolbar={params.get("dock") === null}
          {...(store
            ? { comments: store, frame: "none" as const, user: { id: "me", name: "Me" } }
            : {})}
          onReady={(e) => {
            const first = e.blocks.list()[1];
            if (store && first)
              void e.comments.create(doc(p(text("Keep this line."))), { blockId: first.id });
            window.__satrain = { ...window.__satrain, doc: e };
          }}
        />
      </div>
    </Page>
  );
}

const container = document.getElementById("root");
if (container)
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
