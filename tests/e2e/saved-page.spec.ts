import { expect, test } from "@playwright/test";

const t = (text: string) => ({ type: "text", text });
const link = (text: string) => ({ ...t(text), marks: [{ type: "link", attrs: { href: text } }] });
const p = (...content: object[]) => ({ type: "paragraph", content });
const li = (...content: object[]) => ({ type: "listItem", content });
const task = (checked: boolean, text: string) => ({
  type: "taskItem",
  attrs: { checked },
  content: [p(t(text))],
});
const of = (type: string, ...content: object[]) => ({ type, content });

const PAGE = {
  type: "doc",
  content: [
    p(t("12")),
    p(t("اتصل على +966 55 123 4567 أو 055-123-4567 الآن، الفرق -45.25 منذ 2026-12-24.")),
    p(t("+966 55 123 4567")),
    p(t("انظر "), link("https://example.com/a/"), t(" الآن")),
    of(
      "bulletList",
      li(p(t("واحد"))),
      li(p(t("two, a line that is long enough to go on in a second line of this column"))),
      li(p(t("3"))),
    ),
    p(t("Call +966 55 123 4567, -45.25.")),
    of(
      "orderedList",
      li(p(t("one")), of("bulletList", li(p(t("داخل"))), li(p(t("4"))))),
      li(p(t("اثنان"))),
    ),
    of("taskList", task(true, "مهمة"), task(false, "task"), task(true, "done")),
    of("blockquote", p(t("اقتباس -5"))),
    of("blockquote", p(t("plain"))),
    of("callout", p(t("تنبيه 0551234567"))),
    of("callout", p(t("note"))),
    of("toggle", of("toggleSummary", t("عنوان")), of("toggleContent", p(t("نص")))),
    of("columns", of("column", p(t("يمين +5"))), of("column", p(t("-5")))),
    p(t("end")),
  ],
};

for (const dir of ["ltr", "rtl"] as const)
  test(`EC-BID-17 a saved page stands as it was written, letter by letter (${dir} page)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1260, height: 1500 });
    await page.goto(`/hosts.html?in=saved&page=${dir}`);
    await page.waitForFunction(() => window.__satrain?.["doc"]?.isMounted);
    await page.evaluate(
      (json) => window.__satrain?.["doc"]?.setContent(json as never, { emit: true }),
      PAGE,
    );
    await expect(page.locator("#saved")).toContainText("end");
    /** Where each letter is in its column, in whole pixels (without spaces, and the names only a screen reader has). */
    const letters = (selector: string): Promise<readonly (readonly [string, number, number])[]> =>
      page.locator(selector).evaluate((root) => {
        const box = root.getBoundingClientRect();
        const out: [string, number, number][] = [];
        const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          if (node.parentElement?.closest("label")) continue;
          // What a closed toggle holds is laid out in Chromium, and not seen.
          const toggle = node.parentElement?.closest("details:not([open])");
          if (toggle && !node.parentElement?.closest("summary")) continue;
          const text = node.textContent ?? "";
          for (let i = 0; i < text.length; i += 1) {
            const range = document.createRange();
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            // (The first letter of a wrapped line has a box at the end of the line before too, in Safari.)
            const at = [...range.getClientRects()].at(-1);
            if (at && at.width > 0 && text[i] !== " ")
              out.push([text[i] ?? "", at.left - box.left, at.top - box.top]);
          }
        }
        return out;
      });
    const apart = async (): Promise<string[]> => {
      const [written, saved] = [
        await letters(".satrain-prose[contenteditable=true]"),
        await letters("#saved .satrain-prose"),
      ];
      expect(written.length).toBeGreaterThan(200);
      expect(saved.map(([letter]) => letter).join("")).toBe(
        written.map(([letter]) => letter).join(""),
      );
      return written.flatMap(([letter, x, y], i) => {
        const [, a = 0, b = 0] = saved[i] ?? [];
        return Math.abs(a - x) > 1 || Math.abs(b - y) > 1
          ? [`${letter} ${Math.round(a - x)}, ${Math.round(b - y)}`]
          : [];
      });
    };
    await expect.poll(apart).toEqual([]);
    // A done task is dimmed in both.
    const color = (root: string): Promise<string> =>
      page
        .locator(`${root} li p`, { hasText: "done" })
        .evaluate((el) => getComputedStyle(el).color);
    expect(await color("#saved")).toBe(await color(".satrain-prose[contenteditable=true]"));
  });
