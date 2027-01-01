import { devices, expect, type Page, test } from "@playwright/test";

/** A press in the air between two lines: into the nearer one, at the place across from the pointer. */
const { defaultBrowserType: _browser, ...phone } = devices["iPhone 14"];

const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const item = (...content: object[]) => ({ type: "listItem", content });
const task = (text: string) => ({
  type: "taskItem",
  attrs: { checked: false },
  content: [paragraph(text)],
});

const WORDS = {
  en: ["first", "second", "third", "job", "other", "line", "after"],
  ar: ["الأول", "الثاني", "ثالث", "مهمة", "أخرى", "سطر", "بعده"],
};

async function open(page: Page, url: string, words: readonly string[]): Promise<void> {
  const [first = "", second = "", third = "", job = "", other = "", line = "", after = ""] = words;
  await page.goto(url);
  await expect(page.locator(".ProseMirror").first()).toBeVisible();
  // The code for a press beside the words comes in an idle moment.
  await page.waitForLoadState("networkidle");
  await page.evaluate(
    (content) => window.__satrain?.["doc"]?.setContent({ type: "doc", content }),
    [
      paragraph("top"),
      {
        type: "bulletList",
        content: [
          item(paragraph(first)),
          item(paragraph(second), { type: "bulletList", content: [item(paragraph(third))] }),
        ],
      },
      { type: "taskList", content: [task(job), task(other)] },
      paragraph(line),
      paragraph(after),
      paragraph("end"),
    ],
  );
}

/** The line with the caret in it, `|` where the caret is. */
const caret = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const editor = window.__satrain?.["doc"];
    if (!editor) return "";
    const { $from, empty } = editor.tiptap.state.selection;
    const text = $from.parent.textContent;
    return empty
      ? `${text.slice(0, $from.parentOffset)}|${text.slice($from.parentOffset)}`
      : "a selection";
  });

/** Where a line's words are, and the line itself. */
const boxes = (page: Page, text: string) =>
  page.evaluate((words) => {
    const line = [...document.querySelectorAll<HTMLElement>(".ProseMirror p")].find(
      (el) => el.textContent === words,
    );
    if (!line) throw new Error(`no line ${words}`);
    const range = document.createRange();
    range.selectNodeContents(line);
    const { left, right } = range.getBoundingClientRect();
    const { top, bottom, left: from, right: to } = line.getBoundingClientRect();
    return { left, right, top, bottom, from, to };
  }, text);

for (const [how, mobile] of [
  ["mouse", false],
  ["finger", true],
] as const) {
  test.describe(how, () => {
    test.use(mobile ? { ...phone } : {});
    for (const [lang, words] of [
      ["en", WORDS.en],
      ["ar", WORDS.ar],
    ] as const) {
      test(`EC-SEL-55 a press between two lines goes into the nearer one, across from the pointer (${how}, ${lang})`, async ({
        page,
      }) => {
        await open(page, `/${mobile ? "mobile.html" : ""}${lang === "ar" ? "?rtl" : ""}`, words);
        const got: string[] = [];
        const wanted: string[] = [];
        for (const i of [0, 1, 3, 5]) {
          const upper = words[i] ?? "";
          const lower = words[i + 1] ?? "";
          const a = await boxes(page, upper);
          const b = await boxes(page, lower);
          for (const share of [0.2, 0.8]) {
            const [text, line] = share < 0.5 ? [upper, a] : [lower, b];
            const y = a.bottom + (b.top - a.bottom) * share;
            for (const [end, x] of [
              ["start", lang === "ar" ? line.right - 1 : line.left + 1],
              ["end", lang === "ar" ? line.from + 30 : line.to - 30],
            ] as const) {
              // Away from here, and long enough after the last press that the two are no double click.
              await page.evaluate(() => window.__satrain?.["doc"]?.selection.set(1));
              await page.waitForTimeout(600);
              if (mobile) await page.touchscreen.tap(x, y);
              else await page.mouse.click(x, y);
              await expect.poll(() => caret(page)).not.toBe("|top");
              await page.waitForTimeout(100); // a phone reports its own caret later
              const place = `${upper} / ${lower} ${share} ${end}: `;
              got.push(place + (await caret(page)));
              wanted.push(place + (end === "start" ? `|${text}` : `${text}|`));
            }
          }
        }
        expect(got).toEqual(wanted);
      });
    }
  });
}
