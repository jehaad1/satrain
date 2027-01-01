import { expect, type Page, test } from "@playwright/test";

const t = (text: string) => ({ type: "text", text });
const of = (type: string, ...content: object[]) => ({ type, content });
const a = (type: string, attrs: object, ...content: object[]) => ({ type, attrs, content });
const p = (...words: (string | object)[]) =>
  of("paragraph", ...words.map((word) => (typeof word === "string" ? t(word) : word)));
const cell = (...content: object[]) => of("tableCell", ...content);

const LONG =
  "It is long enough to go on in a second line, office and fluffy waffles  with two spaces, and then in a third.";
const ARABIC = "سطر طويل بما يكفي ليلتف في مكان ضيق، ثم يمضي إلى سطر آخر بعده، ثم إلى سطر ثالث.";
const PICTURE =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

/** Every kind of block, with words beside it. */
const PAGE = [
  a("heading", { level: 1 }, t("A page")),
  p(LONG),
  p(ARABIC),
  of("paragraph"),
  a("heading", { level: 2 }, t("A second heading that goes on in another line in a narrow window")),
  p("bold ", { ...t("words  and more"), marks: [{ type: "code" }] }, " ", LONG),
  p("one", of("hardBreak"), "two"),
  a("heading", { level: 3 }, t("Three")),
  of("bulletList", of("listItem", p(LONG), of("bulletList", of("listItem", p(ARABIC))))),
  of("orderedList", of("listItem", p("one")), of("listItem", p(ARABIC), p("more"))),
  of("taskList", a("taskItem", { checked: true }, p(LONG)), a("taskItem", {}, p(ARABIC))),
  of("blockquote", p(LONG), p("two")),
  of("callout", p(LONG)),
  a("callout", { variant: "warning" }, p(ARABIC)),
  of("toggle", of("toggleSummary", t(LONG)), of("toggleContent", p("inside"))),
  of("toggle", of("toggleSummary", t(ARABIC)), of("toggleContent", p("inside"))),
  a("codeBlock", { language: "typescript" }, t(`const a = 1;\n  return a; // ${LONG}`)),
  of("divider"),
  p("between"),
  a("mathBlock", { latex: "\\frac{a}{b}" }),
  p("inline ", a("mathInline", { latex: "x^2" }), " formula"),
  of(
    "table",
    of("tableRow", of("tableHeader", p("Head")), of("tableHeader", p("Two"))),
    of("tableRow", cell(p(LONG)), cell(p(ARABIC))),
    of("tableRow", cell(p("c")), cell(of("bulletList", of("listItem", p("x"))))),
  ),
  p("after a table"),
  of("table", of("tableRow", cell(p("a")), cell(p("b")))),
  a("heading", { level: 2 }, t("After a table")),
  of("columns", of("column", p(LONG)), of("column", p(ARABIC))),
  a("image", { src: PICTURE, alt: "", width: 50, aspectRatio: 2.5 }, t("What is seen")),
  a("file", { src: "/a.pdf", name: "a.pdf", size: 12_345 }),
  a("bookmark", { url: "https://example.com/", title: "A title", description: "What it says" }),
  a("audio", { src: "/a.mp3", name: "a.mp3" }),
  of("toc"),
  of("pageBreak"),
  a("island", { doc: of("doc", p("inside"), p(LONG)) }),
  a("paragraph", { textAlign: "center" }, t("centered")),
  a("paragraph", { textAlign: "justify" }, t(LONG)),
  a("paragraph", { indent: 2 }, t(LONG)),
  a("paragraph", { indent: 2 }, t(ARABIC)),
  a("paragraph", { backgroundColor: "blue" }, t("on blue")),
  p("The end."),
];

type Line = readonly [words: string, x: number, y: number];

/** Every line of the page, with the kind of block it is in and where it stands from the page's top corner. */
const linesOf = (page: Page, selector: string): Promise<readonly Line[]> =>
  page
    .locator(selector)
    .first()
    .evaluate((root) => {
      const from = root.getBoundingClientRect();
      const out: [string, number, number][] = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const parent = node.parentElement;
        if (!parent || parent.closest("label")) continue;
        if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        // What a closed toggle holds is laid out in Chromium, and not seen.
        if (parent.closest("details:not([open])") && !parent.closest("summary")) continue;
        const text = node.textContent ?? "";
        let last = -1000;
        for (let i = 0; i < text.length; i += 1) {
          if (text[i]?.trim() === "") continue;
          const range = document.createRange();
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          const at = [...range.getClientRects()].at(-1);
          if (!at?.width) continue;
          const y = at.top - from.top;
          if (Math.abs(y - last) > 3) out.push(["", at.left - from.left, y]);
          last = y;
          const line = out.at(-1);
          if (line) line[0] += text[i];
        }
      }
      return out;
    });

/** The page from top to bottom and back: what comes with the scrolling (colors, marks) is there. */
const readThrough = async (page: Page): Promise<void> => {
  await page.evaluate(async () => {
    for (let y = 0; y < document.documentElement.scrollHeight; y += 600) {
      scrollTo(0, y);
      await new Promise((done) => setTimeout(done, 60));
    }
    scrollTo(0, 0);
    // The header row of a table goes with the scrolling: it is back in its place when the next frame is drawn.
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  });
};

for (const width of [390, 760, 1200])
  for (const dir of ["ltr", "rtl"] as const)
    test(`EC-BID-17 every line of a saved page ends and stands where it did (${width} wide, ${dir})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/hosts.html?in=saved&only=editor&page=${dir}`);
      await page.waitForFunction(() => window.__satrain?.["doc"]?.isMounted);
      const json = await page.evaluate((content) => {
        const editor = window.__satrain?.["doc"];
        editor?.setContent({ type: "doc", content } as never);
        return editor?.getJSON() as never;
      }, PAGE);
      await expect(page.locator(".satrain-math[data-drawn]")).toHaveCount(2);
      await expect(page.locator(".satrain-player__time")).toHaveText("0:00");
      await expect(page.locator(".satrain-island p")).toHaveCount(2);
      await readThrough(page);
      const written = await linesOf(page, "[contenteditable=true]");
      expect(written.length).toBeGreaterThan(60);

      await page.goto(`/hosts.html?in=saved&only=saved&page=${dir}`);
      await page.waitForFunction(() => window.__saved);
      await page.evaluate((content) => window.__saved?.(content), json);
      await expect(page.locator(".satrain-math[data-drawn]")).toHaveCount(2);
      await expect(page.locator(".satrain-player__time")).toHaveText("0:00");
      await readThrough(page);
      const apart = async (): Promise<string[]> => {
        const saved = await linesOf(page, "#saved .satrain-prose");
        return written.flatMap(([words, x, y], i) => {
          const [now = "", a = 0, b = 0] = saved[i] ?? [];
          const same = now === words && Math.abs(a - x) < 1 && Math.abs(b - y) < 1;
          return same ? [] : [`${words}: ${now} ${Math.round(a - x)}, ${Math.round(b - y)}`];
        });
      };
      await expect.poll(apart).toEqual([]);
    });

test("EC-BID-19 the size of a file reads forward in a page from the right", async ({ page }) => {
  await page.goto("/hosts.html?in=saved&page=rtl");
  await page.waitForFunction(() => window.__saved && window.__satrain?.["doc"]?.isMounted);
  const file = a("file", { src: "/a.pdf", name: "a.pdf", size: 12_345 });
  await page.evaluate(
    (json) => {
      window.__satrain?.["doc"]?.setContent(json as never, { emit: true });
    },
    of("doc", file),
  );
  const sizes = page.locator(".satrain-file__size");
  await expect(sizes).toHaveCount(2);
  for (const size of await sizes.all())
    expect(
      await size.evaluate((el) => {
        const left = (at: number): number => {
          const range = document.createRange();
          range.setStart(el.firstChild as Node, at);
          range.setEnd(el.firstChild as Node, at + 1);
          return range.getBoundingClientRect().left;
        };
        return left(0) < left((el.textContent ?? "").length - 1);
      }),
    ).toBe(true);
});
