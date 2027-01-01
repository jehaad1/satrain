import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { box, docSurface, openIn, settled } from "./helpers.ts";

/** A phone: a coarse pointer, a narrow screen. Synthetic touch in Chromium; a real device is a separate check. */
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== "chromium", "Synthetic touch is Chromium-only (CDP)");
});

interface Point {
  readonly x: number;
  readonly y: number;
}
const center = async (l: Locator): Promise<Point> => {
  const b = await box(l);
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
};

/** One finger from `from` to `to`: `stay` ms on the last point, `rest` ms on the first (0: at once, as a swipe). */
async function finger(page: Page, from: Point, to: Point, stay = 0, rest = 0): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", at?: Point): Promise<unknown> =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [at] : [] });
  await send("touchStart", from);
  if (rest > 0) await page.waitForTimeout(rest);
  for (let i = 1; i <= 8; i++) {
    await send("touchMove", {
      x: from.x + ((to.x - from.x) * i) / 8,
      y: from.y + ((to.y - from.y) * i) / 8,
    });
    await page.waitForTimeout(20);
  }
  if (stay > 0) await page.waitForTimeout(stay);
  await send("touchEnd");
  await cdp.detach();
}

const cell = (page: Page, row: number, column: number): Locator =>
  docSurface(page).locator("tr").nth(row).locator("td, th").nth(column);
const knob = (page: Page, corner: "first" | "last"): Locator =>
  page.locator(`.satrain-table-knob[data-corner="${corner}"]`);
const picked = (page: Page): Promise<string> =>
  docSurface(page)
    .locator(".selectedCell")
    .evaluateAll((all) => all.map((c) => c.textContent?.trim() ?? "").join(" "));
const firstColumn = (page: Page): Promise<string[]> =>
  docSurface(page)
    .locator("tr")
    .evaluateAll((all) => all.map((r) => r.firstElementChild?.textContent?.trim() ?? ""));

/** A page with a table of 9 rows by 5 columns ("23" is row 2, column 3), and lines enough to scroll. */
async function open(page: Page, rtl: boolean): Promise<void> {
  await page.goto("/");
  await expect(docSurface(page)).toBeVisible();
  if (rtl) await openIn(page, "ar");
  await expect(docSurface(page)).toHaveCSS("direction", rtl ? "rtl" : "ltr");
  await page.evaluate(() => {
    const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
    const rows = Array.from({ length: 9 }, (_, r) => ({
      type: "tableRow",
      content: Array.from({ length: 5 }, (_, c) => ({
        type: r === 0 ? "tableHeader" : "tableCell",
        content: [p(`${r}${c}`)],
      })),
    }));
    window.__satrain?.["doc"]?.setContent({
      type: "doc",
      content: [p("Before"), { type: "table", content: rows }, ...Array.from("abcdefghijkl", p)],
    });
  });
  await expect(cell(page, 8, 0)).toBeVisible();
}

for (const rtl of [false, true]) {
  const side = rtl ? "right to left" : "left to right";

  test(`EC-TBL-46 a finger picks cells from the handle of a cell, and by the knobs at the corners (${side})`, async ({
    page,
  }) => {
    await open(page, rtl);
    await cell(page, 2, 1).tap();
    const handle = page.locator(".satrain-table-cell");
    await expect(handle).toBeVisible();
    await finger(page, await center(handle), await center(cell(page, 4, 2)));
    await expect.poll(() => picked(page)).toBe("21 22 31 32 41 42");
    // The knobs are on the corners, and a finger can take them.
    const [first, last] = [await box(cell(page, 2, 1)), await box(cell(page, 4, 2))];
    const [a, b] = [await center(knob(page, "first")), await center(knob(page, "last"))];
    expect(a.y).toBeCloseTo(first.top, 0);
    expect(a.x).toBeCloseTo(rtl ? first.right : first.left, 0);
    expect(b.y).toBeCloseTo(last.bottom, 0);
    expect(b.x).toBeCloseTo(rtl ? last.left : last.right, 0);
    const round = await box(knob(page, "last"));
    expect(round.width).toBe(round.height);
    const reach = await knob(page, "last").evaluate((el) => {
      const s = getComputedStyle(el, "::after");
      return [Number.parseFloat(s.width), Number.parseFloat(s.height)];
    });
    expect(Math.min(...reach)).toBeGreaterThanOrEqual(44);
    // One corner moves, the other one stays; also over each other.
    await finger(page, b, await center(cell(page, 3, 1)));
    await expect.poll(() => picked(page)).toBe("21 31");
    await finger(page, await center(knob(page, "first")), await center(cell(page, 1, 0)));
    await expect.poll(() => picked(page)).toBe("10 11 20 21 30 31");
    await finger(page, await center(knob(page, "last")), await center(cell(page, 1, 0)));
    await expect.poll(() => picked(page)).toBe("10");
    expect(await page.evaluate(() => window.__satrain?.["doc"]?.isFocused)).toBe(true);
    // At the side of a table that is wider than the page it goes on, and the table follows.
    const wrapper = await box(docSurface(page).locator(".tableWrapper"));
    const from = await center(knob(page, "last")); // on the border: a level drag stays in its row
    await finger(page, from, { x: rtl ? wrapper.left + 6 : wrapper.right - 6, y: from.y }, 1500);
    await expect.poll(() => picked(page)).toBe("10 11 12 13 14");
    await settled(page);
    const axe = await new AxeBuilder({ page })
      .include(".satrain-table-grips")
      .disableRules(["region"])
      .analyze();
    expect(axe.violations).toEqual([]);
    // A tap in the text ends it.
    await cell(page, 5, 4).tap();
    await expect(knob(page, "last")).toHaveCount(0);
  });

  test(`EC-TBL-47 a thumb that scrolls beside a table, also from a handle, moves no row and opens nothing (${side})`, async ({
    page,
  }) => {
    await open(page, rtl);
    await cell(page, 2, 1).tap();
    await expect(page.locator(".satrain-table-grip[data-near]")).toHaveCount(2);
    const before = await firstColumn(page);
    const scrolled = (): Promise<number> => page.evaluate(() => window.scrollY);
    const row = await box(cell(page, 7, 0));
    const x = rtl ? row.right + 8 : row.left - 8;
    await finger(page, { x, y: row.top + 10 }, { x, y: row.top - 190 });
    await expect.poll(scrolled).toBeGreaterThan(100);
    // The same where a handle is in sight: the one of the row and the one of the column.
    for (const axis of ["row", "column"]) {
      await page.evaluate(() => window.scrollTo(0, 0));
      const near = page.locator(`.satrain-table-grip[data-axis="${axis}"][data-near]`);
      await settled(page);
      const from = await center(near);
      await finger(page, from, { x: from.x, y: from.y - 120 });
      await expect.poll(scrolled, axis).toBeGreaterThan(60);
      expect(await firstColumn(page), axis).toEqual(before);
      await expect(page.getByRole("menu")).toHaveCount(0);
      await expect(docSurface(page).locator(".selectedCell")).toHaveCount(0);
    }
  });

  test(`EC-TBL-49 a finger that rests on a handle lifts its line, drags it, and one undo puts it back (${side})`, async ({
    page,
  }) => {
    await open(page, rtl);
    await cell(page, 2, 1).tap();
    const before = await firstColumn(page);
    const grip = page.locator('.satrain-table-grip[data-axis="row"][data-near]');
    await finger(page, await center(grip), await center(cell(page, 4, 1)), 0, 450);
    await expect
      .poll(() => firstColumn(page))
      .toEqual(["00", "10", "30", "40", "20", "50", "60", "70", "80"]);
    await page.evaluate(() => window.__satrain?.["doc"]?.commands.undo());
    expect(await firstColumn(page)).toEqual(before);
    // Resting alone shows that the line is held; let go where it is and its menu opens, as after a tap.
    await cell(page, 5, 1).tap();
    await settled(page);
    const at = await center(grip);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
    await expect(page.locator(".satrain-table-copy")).toBeVisible();
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(page.locator(".satrain-table-copy")).toHaveCount(0);
    await expect(page.getByRole("menu")).toBeVisible();
    expect(await firstColumn(page)).toEqual(before);
  });

  test(`EC-TBL-50 a picture of a column shows the side where the column goes, in the bar and in the menu (${side})`, async ({
    page,
  }) => {
    await open(page, rtl);
    await cell(page, 2, 1).tap();
    /** On which side of the picture the drawing of "a line to the left" ends up, as it is seen. */
    const flipped = (l: Locator): Promise<boolean> =>
      l
        .locator("svg")
        .first()
        .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a < 0);
    const words = rtl
      ? ["إدراج عمود قبله", "إدراج عمود بعده", "نقل العمود إلى ما قبله", "نقل العمود إلى ما بعده"]
      : ["Insert column before", "Insert column after", "Move column before", "Move column after"];
    for (const name of words.slice(0, 2)) {
      const button = page.getByRole("toolbar").getByRole("button", { name, exact: true });
      expect(await flipped(button), name).toBe(rtl);
    }
    await page.locator('.satrain-table-grip[data-axis="column"][data-near]').tap();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    for (const name of words) {
      const item = menu.getByRole("menuitem", { name, exact: true });
      expect(await flipped(item), name).toBe(rtl);
    }
  });
}
