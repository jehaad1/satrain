import type { JSONObject } from "@satrain/core";

type Say = (en: string, ar: string) => string;

const n = (type: string, attrs: JSONObject, ...content: JSONObject[]): JSONObject => ({
  type,
  attrs,
  ...(content.length ? { content } : {}),
});
const t = (text: string, ...marks: (string | JSONObject)[]): JSONObject => ({
  type: "text",
  text,
  ...(marks.length ? { marks: marks.map((m) => (typeof m === "string" ? { type: m } : m)) } : {}),
});
const p = (...parts: (string | JSONObject)[]): JSONObject =>
  n("paragraph", {}, ...parts.map((x) => (typeof x === "string" ? t(x) : x)));
const h = (level: number, text: string): JSONObject => n("heading", { level }, t(text));
const li = (...content: JSONObject[]): JSONObject => n("listItem", {}, ...content);
const task = (checked: boolean, ...content: JSONObject[]): JSONObject =>
  n("taskItem", { checked }, ...content);
const link = (href: string): JSONObject => ({ type: "link", attrs: { href } });

/** One page that a person could have written, with every block in it (both languages say the same). */
export function lookContent(say: Say): JSONObject {
  const row = (cells: readonly string[], head = false): JSONObject =>
    n(
      "tableRow",
      {},
      ...cells.map((c, i) =>
        n(head ? "tableHeader" : "tableCell", i > 0 ? { align: say("right", "left") } : {}, p(c)),
      ),
    );
  const toggle = (attrs: JSONObject, title: string, ...body: JSONObject[]): JSONObject =>
    n("toggle", attrs, n("toggleSummary", {}, t(title)), n("toggleContent", {}, ...body));
  return n(
    "doc",
    {},
    h(1, say("A week in AlUla", "أسبوع في العلا")),
    p(
      say(
        "Seven days between sandstone and palm groves. The plan is ",
        "سبعة أيام بين الجبال الرملية وبساتين النخيل. الخطة ",
      ),
      t(say("simple", "بسيطة"), "bold"),
      say(": walk early, rest at noon, and read ", ": نمشي باكرا، نرتاح ظهرا، ونقرأ "),
      t(say("the full guide", "الدليل الكامل"), link("https://example.com/guide")),
      say(" before the second day. Keep ", " قبل اليوم الثاني. احتفظوا بالرمز "),
      t("HEGRA-26", "code"),
      say(" at hand for the tickets, and mind the ", " للتذاكر، وانتبهوا إلى "),
      t(say("closing times", "أوقات الإغلاق"), "highlight"),
      ".",
    ),
    n("toc", {}),
    h(2, say("Before we leave", "قبل السفر")),
    n(
      "taskList",
      {},
      task(true, p(say("Book the train to Madinah", "حجز القطار إلى المدينة"))),
      task(
        false,
        p(say("Pack for cold nights", "تجهيز ملابس لليالي الباردة")),
        n(
          "taskList",
          {},
          task(true, p(say("Wool layer", "طبقة صوف"))),
          task(false, p(say("Head lamp and spare batteries", "مصباح رأس وبطاريات إضافية"))),
        ),
      ),
      task(false, p(say("Share the plan with everyone", "مشاركة الخطة مع الجميع"))),
    ),
    n(
      "callout",
      { variant: "info" },
      p(
        say(
          "Hegra opens at 9:00 AM. The first bus is nearly empty.",
          "يفتح الحجر الساعة 9:00 صباحا، والحافلة الأولى شبه فارغة.",
        ),
      ),
    ),
    n(
      "callout",
      { variant: "warning" },
      p(say("Phones lose signal after the second gate.", "تنقطع شبكة الجوال بعد البوابة الثانية.")),
      p(say("Save the maps before you go in.", "احفظوا الخرائط قبل الدخول.")),
    ),
    h(2, say("Day by day", "يوما بيوم")),
    n(
      "orderedList",
      {},
      li(
        p(
          say(
            "Old Town at sunset, then dinner by the citadel.",
            "البلدة القديمة عند الغروب، ثم العشاء قرب القلعة.",
          ),
        ),
      ),
      li(
        p(say("Hegra, with a guide who knows the tombs.", "الحجر، مع مرشد يعرف المقابر.")),
        n(
          "bulletList",
          {},
          li(
            p(
              say(
                "Qasr al-Farid first, before the light gets hard",
                "قصر الفريد أولا قبل أن تشتد الشمس",
              ),
            ),
          ),
          li(p(say("Jabal Ithlib after lunch", "جبل إثلب بعد الغداء"))),
        ),
      ),
      li(p(say("Elephant Rock and a slow evening.", "جبل الفيل ومساء هادئ."))),
    ),
    n(
      "image",
      { src: "/look.svg", alt: say("Sandstone at dusk", "صخور رملية عند الغروب") },
      t(say("The light at 5:40 PM, facing west.", "الضوء عند 5:40 مساء باتجاه الغرب.")),
    ),
    h(3, say("What it costs", "التكلفة")),
    n(
      "table",
      {},
      row([say("Item", "البند"), say("Days", "الأيام"), say("Cost", "التكلفة")], true),
      row([say("Guest house", "بيت الضيافة"), "6", say("2,700 SAR", "2,700 ريال")]),
      row([say("Car", "السيارة"), "4", say("960 SAR", "960 ريال")]),
      row([say("Tickets", "التذاكر"), "2", say("380 SAR", "380 ريال")]),
    ),
    toggle(
      { open: true },
      say("Where the numbers come from", "من أين جاءت الأرقام"),
      p(say("Prices are for two people, off season.", "الأسعار لشخصين خارج الموسم.")),
    ),
    toggle({}, say("If it rains", "إذا أمطرت"), p(say("Museum day.", "يوم للمتحف."))),
    n(
      "blockquote",
      {},
      p(
        say(
          "The desert is quiet enough to hear yourself plan.",
          "الصحراء هادئة بما يكفي لتسمع نفسك وأنت تخطط.",
        ),
      ),
    ),
    n("divider", {}),
    h(2, say("Notes for the curious", "ملاحظات للفضوليين")),
    n(
      "columns",
      {},
      n(
        "column",
        {},
        h(4, say("Sunrise", "الشروق")),
        p(
          say(
            "Start from the east side and keep the rock behind you.",
            "ابدؤوا من الجهة الشرقية واجعلوا الصخر خلفكم.",
          ),
        ),
      ),
      n(
        "column",
        {},
        h(4, say("Sunset", "الغروب")),
        p(
          say(
            "The viewpoint fills up. Arrive forty minutes early.",
            "تمتلئ المطلة سريعا. احضروا قبل أربعين دقيقة.",
          ),
        ),
      ),
    ),
    p(
      say("How far you see from a height ", "المسافة التي تراها من ارتفاع "),
      n("mathInline", { latex: "h" }),
      ":",
    ),
    n("mathBlock", { latex: "d \\approx \\sqrt{2 R h} = 3.57 \\sqrt{h}" }),
    {
      type: "codeBlock",
      attrs: { language: "typescript" },
      content: [
        t(
          'const golden = (sunset: Date) => {\n  // Forty minutes before the sun is gone.\n  return new Date(sunset.getTime() - 40 * 60_000);\n};\n\nconsole.log(golden(new Date("2026-12-28T17:46")));',
        ),
      ],
    },
    p(say("Back home by Friday.", "العودة يوم الجمعة.")),
  );
}
