import { expect, type Locator, type Page, test } from "@playwright/test";
import { box } from "./helpers.ts";

/** A phone: a coarse pointer, a narrow screen. Synthetic touch in Chromium; a real device is a separate check. */
test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test.beforeEach(({ browserName }) => {
  test.skip(browserName !== "chromium", "Synthetic touch is Chromium-only (CDP)");
});

interface Point {
  readonly x: number;
  readonly y: number;
}

async function open(page: Page, query = ""): Promise<void> {
  await page.goto(`/database.html${query}`);
  await expect(page.locator(".satrain-database .satrain-db-tabs").first()).toBeVisible();
}

const center = async (l: Locator): Promise<Point> => {
  const b = await box(l);
  return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
};

const at = (p: Point): [number, number] => [p.x, p.y];

/** One finger from `from` to `to`: `rest` ms on the first point (0 = a swipe) and `stay` ms on the last. */
async function finger(
  page: Page,
  from: Point,
  to: Point,
  rest = 500,
  stay = 0,
  /** The page does nothing else for this long while the finger rests, ms. */
  busy = 0,
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", at?: Point): Promise<unknown> =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: at ? [at] : [] });
  await send("touchStart", from);
  const stalled = busy
    ? page.evaluate((ms) => {
        const until = performance.now() + ms;
        while (performance.now() < until);
      }, busy)
    : null;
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
  await stalled;
  await cdp.detach();
}

const names = (page: Page): Promise<string[]> =>
  page.locator('.satrain-db-body .satrain-db-td[data-cell$=":0"]').allInnerTexts();
const pageScrollsSideways = (page: Page): Promise<boolean> =>
  page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  );

/** Pairs of the elements `selector` finds that are drawn over each other. */
const crossing = (page: Page, selector: string): Promise<string[]> =>
  page.locator(selector).evaluateAll((els) => {
    const at = els
      .map((e) => ({ text: e.textContent ?? "", box: e.getBoundingClientRect(), el: e }))
      // A value on a line its row does not show is not drawn.
      .filter((e) => e.box.top < (e.el.parentElement?.getBoundingClientRect().bottom ?? 0));
    if (at.length < 6) return [`only ${at.length} elements`];
    return at.flatMap((a, i) =>
      at
        .slice(i + 1)
        .filter(
          (b) =>
            Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left) > 1 &&
            Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top) > 1,
        )
        .map((b) => `${a.text} over ${b.text}`),
    );
  });

for (const rtl of [false, true]) {
  const q = rtl ? "&rtl" : "";
  const lang = rtl ? "ar" : "en";
  const sign = rtl ? -1 : 1;

  test(`a finger moves a table row by its one handle; a tap on it opens the row's menu (${lang})`, async ({
    page,
  }) => {
    await open(page, `?view=table${q}`);
    // Manual order: the sample's first view is sorted, and a sorted table has no row order to change.
    await page.getByRole("button", { name: rtl ? /^ترتيب/ : /^Sort/ }).click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: rtl ? /إزالة/ : /Remove/ })
      .first()
      .click();
    const before = await names(page);
    const more = page.locator(".satrain-db-row__more");
    let from = await center(more.nth(0));
    // The handles stand where a thumb scrolls: a swipe that starts on one changes nothing.
    await finger(page, from, { x: from.x, y: from.y - 44 * 2.3 }, 0);
    await page.waitForTimeout(400);
    expect(await names(page)).toEqual(before);
    from = await center(more.nth(0));
    await finger(page, from, { x: from.x, y: from.y + 44 * 2.3 });
    await expect
      .poll(() => names(page))
      .toEqual([before[1], before[2], before[0], ...before.slice(3)]);
    await expect(page.getByRole("menu")).toHaveCount(0);
    await more.nth(1).tap();
    await expect(page.getByRole("menu")).toBeVisible();
  });

  test(`EC-DBX-98 what a finger presses in a table is a finger high (${lang})`, async ({
    page,
  }) => {
    await open(page, `?${q}`);
    const reach = (selector: string): Promise<number> =>
      page
        .locator(selector)
        .first()
        .evaluate((el) => {
          el.scrollIntoView({ block: "center" });
          const b = el.getBoundingClientRect();
          const root = el.ownerDocument;
          const x = b.left + b.width / 2;
          const hit = (y: number): boolean => el.contains(root.elementFromPoint(x, y));
          let n = 0;
          for (let y = b.top - 8; y < b.bottom + 8; y += 0.5) if (hit(y)) n += 0.5;
          return n;
        });
    for (const part of ["th__menu", "sum", "new"])
      expect(await reach(`.satrain-db-${part}`), part).toBeGreaterThanOrEqual(43.5);
    expect(await reach(".satrain-db-tabs [role=tab]"), "tab").toBeGreaterThanOrEqual(43.5);
  });

  test(`EC-DBX-86 a swipe from the bar under the rows adds nothing, a finger that rested adds as many as it drags (${lang})`, async ({
    page,
  }) => {
    await open(page, `?view=table${q}`);
    const rows = page.locator(".satrain-db-body [data-row]");
    const bar = page.locator(".satrain-db-addrow");
    const count = await rows.count();
    await bar.scrollIntoViewIfNeeded();
    // The bar is as wide as the table: the part a phone shows.
    const seen = async (): Promise<Point> => ({ x: 195, y: (await center(bar)).y });
    let at = await seen();
    await finger(page, at, { x: at.x, y: at.y + 100 }, 0);
    await page.waitForTimeout(400);
    await expect(rows).toHaveCount(count);
    await bar.scrollIntoViewIfNeeded();
    at = await seen();
    await finger(page, at, { x: at.x, y: at.y + 44 * 2 });
    await expect(rows).toHaveCount(count + 2);
    at = await seen();
    await page.touchscreen.tap(at.x, at.y);
    await expect(rows).toHaveCount(count + 3);
  });

  test(`a resting finger moves a column, and its edge resizes it (${lang})`, async ({ page }) => {
    await open(page, `?view=table${q}`);
    const th = page.locator(".satrain-db-th__name");
    const [first, second] = await th.allInnerTexts();
    const width = async (): Promise<number> =>
      (await box(page.locator(".satrain-db-th").nth(1))).width;
    const w = await width();
    // The first column fills a phone: its far edge is reached by scrolling the table.
    const handle = page.locator(".satrain-db-th__resize").first();
    await handle.scrollIntoViewIfNeeded();
    const edge = await center(handle);
    await finger(page, edge, { x: edge.x - 60 * sign, y: edge.y }, 0);
    await expect.poll(width).toBeCloseTo(w - 60, -1);
    const a = await center(th.nth(0));
    await finger(page, a, { x: a.x + (await width()) * sign, y: a.y });
    await expect.poll(async () => (await th.allInnerTexts()).slice(0, 2)).toEqual([second, first]);
  });

  test(`a resting finger reorders the gallery; a swipe only scrolls it (${lang})`, async ({
    page,
  }) => {
    await open(page, `?view=gallery${q}`);
    const titles = (): Promise<string[]> => page.locator(".satrain-db-card__title").allInnerTexts();
    const before = await titles();
    const card = await box(page.locator(".satrain-db-card").first());
    const from = { x: card.left + card.width / 2, y: card.top + 30 };
    await finger(page, from, { x: from.x, y: from.y + 40 }, 0);
    expect(await titles()).toEqual(before);
    // The page goes on moving for a moment after the finger is gone.
    const top = async (): Promise<number> =>
      (await box(page.locator(".satrain-db-card").first())).top;
    let last = Number.NaN;
    await expect
      .poll(async () => {
        const before = last;
        last = await top();
        return last === before;
      })
      .toBe(true);
    const again = await box(page.locator(".satrain-db-card").first());
    const start = { x: from.x, y: again.top + 30 };
    await finger(page, start, { x: start.x, y: start.y + card.height + 60 });
    await expect.poll(async () => (await titles()).slice(0, 2)).toEqual([before[1], before[0]]);
  });

  test(`board: a resting finger moves a card, the grip moves its column (${lang})`, async ({
    page,
  }) => {
    await open(page, `?view=board${q}`);
    const column = page.locator(".satrain-db-column");
    const cards = column.nth(0).locator(".satrain-db-card__title");
    const before = await cards.allInnerTexts();
    const from = await center(cards.nth(0));
    const last = await box(column.nth(0).locator(".satrain-db-card").last());
    await finger(page, from, { x: from.x, y: last.top + last.height - 4 });
    await expect.poll(() => cards.allInnerTexts()).toEqual([...before.slice(1), before[0]]);
    const order = (): Promise<(string | null)[]> =>
      column.evaluateAll((els) => els.map((el) => el.getAttribute("data-column")));
    const keys = await order();
    const grip = await center(page.locator(".satrain-db-column__grip").first());
    // The next column is mostly off the screen: held at the edge, the board scrolls to it.
    const edge = { x: rtl ? 25 : 365, y: grip.y };
    await finger(page, grip, edge, 0, 600);
    await expect.poll(async () => (await order()).indexOf(keys[0] ?? "")).toBeGreaterThan(0);
  });

  test(`calendar: a resting finger across empty days creates an item that long (${lang})`, async ({
    page,
  }) => {
    await open(page, `?view=calendar${q}`);
    const week = page.locator(".satrain-db-cal-week").last();
    await week.scrollIntoViewIfNeeded();
    const event = page.locator(".satrain-db-cal-event:not(.satrain-db-lift)");
    const count = await event.count();
    const day = async (i: number): Promise<Point> => {
      const b = await box(week.locator(".satrain-db-cal-day").nth(i));
      return { x: b.left + b.width / 2, y: b.top + b.height - 14 };
    };
    await finger(page, await day(1), await day(3), 0);
    await expect(event).toHaveCount(count); // a swipe creates nothing
    await finger(page, await day(1), await day(3));
    await expect(event).toHaveCount(count + 1);
    const span = await week
      .locator(".satrain-db-cal-event:not(.satrain-db-lift)")
      .last()
      .evaluate((el) => (el as HTMLElement).style.getPropertyValue("--satrain-cal-span"));
    expect(span).toBe("3");
  });

  test(`EC-DBX-78 calendar: the page is busy while the finger rests, the item is made all the same (${lang})`, async ({
    page,
  }) => {
    await open(page, `?view=calendar${q}`);
    const week = page.locator(".satrain-db-cal-week").last();
    await week.scrollIntoViewIfNeeded();
    const event = page.locator(".satrain-db-cal-event:not(.satrain-db-lift)");
    const count = await event.count();
    const day = async (i: number): Promise<Point> => {
      const b = await box(week.locator(".satrain-db-cal-day").nth(i));
      return { x: b.left + b.width / 2, y: b.top + b.height - 14 };
    };
    // A swipe before it: a browser that is scrolling asks a slow page even less.
    await finger(page, await day(1), await day(3), 0);
    await finger(page, await day(1), await day(3), 500, 0, 700);
    await expect(event).toHaveCount(count + 1);
  });

  test(`EC-DBX-78 board: the page is busy while the finger rests, the card moves all the same (${lang})`, async ({
    page,
  }) => {
    await open(page, `?view=board${q}`);
    const cards = page.locator(".satrain-db-column").first().locator(".satrain-db-card");
    const before = await cards.allInnerTexts();
    const [first, last] = [cards.first(), cards.last()];
    await first.scrollIntoViewIfNeeded();
    const from = await center(first);
    const b = await box(last);
    await finger(page, from, { x: from.x, y: b.bottom - 4 }, 500, 0, 700);
    await expect.poll(async () => (await cards.allInnerTexts())[0]).not.toBe(before[0]);
    expect(await cards.count()).toBe(before.length);
  });

  test(`timeline: a finger creates along the "new" lane and moves a bar (${lang})`, async ({
    page,
  }) => {
    await open(page, `?view=timeline${q}`);
    const bars = page.locator(".satrain-db-tl-bar");
    const count = await bars.count();
    const b = await box(page.locator(".satrain-db-timeline").first());
    const lane = await center(page.locator(".satrain-db-tl-newlane"));
    const x = rtl ? b.left + 120 : b.left + b.width - 120;
    await finger(page, { x, y: lane.y }, { x: x + 50 * sign, y: lane.y });
    await expect(bars).toHaveCount(count + 1);
    // The card of the new item is a sheet on a phone: a tap beside it puts it away.
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.touchscreen.tap(b.left + b.width / 2, 30);
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const visible = bars.first();
    await visible.scrollIntoViewIfNeeded();
    const from = await center(visible);
    // A finger rests on the bar first: without that it scrolls (EC-DBX-85).
    const was = await visible.getAttribute("aria-label");
    await finger(page, from, { x: from.x + 42 * sign, y: from.y });
    await expect(visible).not.toHaveAttribute("aria-label", was ?? "");
    await expect(page.getByRole("dialog")).toHaveCount(0); // the drag's click opens nothing
  });

  test(`EC-DBX-85 moving or resizing an item never opens it, and a swipe over one scrolls (${lang})`, async ({
    page,
  }) => {
    const card = page.locator(".satrain-db-event, .satrain-db-page");
    await open(page, `?view=timeline${q}`);
    const bar = page.locator(".satrain-db-tl-bar").first();
    const label = async (l: Locator): Promise<string> => (await l.getAttribute("aria-label")) ?? "";
    const until = async (l: Locator, was: string): Promise<void> => {
      await expect.poll(() => label(l)).not.toBe(was);
      await page.waitForTimeout(400); // the click of a finger comes late
      await expect(card).toHaveCount(0);
    };
    /** A swipe glides on for a while: a place is measured once it stands still. */
    const still = async (l: Locator): Promise<void> => {
      let last = Number.NaN;
      await expect
        .poll(
          async () => {
            const { x, y } = await center(l);
            const moved = Math.abs(x + y - last);
            last = x + y;
            return moved < 0.5;
          },
          { intervals: [120] },
        )
        .toBe(true);
    };
    await bar.scrollIntoViewIfNeeded();
    await still(bar);
    const id = await bar.getAttribute("data-event");
    const same = page.locator(`.satrain-db-tl-bar[data-event="${id}"]`);
    let was = await label(same);
    let at = await center(same);
    await finger(page, at, { x: at.x + 60, y: at.y }, 0);
    await page.waitForTimeout(400);
    expect(await label(same), "a swipe over it").toBe(was);
    await expect(card).toHaveCount(0);
    await still(same);
    // The swipe can leave it half under the names, where its end cannot be pressed.
    await same.evaluate((el) => el.scrollIntoView({ block: "nearest", inline: "center" }));
    await still(same);
    at = await center(same.locator(".satrain-db-tl-handle--end"));
    // Short enough to be a tap for the browser too.
    await finger(page, at, { x: at.x + (rtl ? -12 : 12), y: at.y });
    await until(same, was);
    // An event with times, in the day.
    await open(page, `?timed&view=calendar${q}`);
    await page.locator(".satrain-db-tg-event").first().scrollIntoViewIfNeeded();
    // One whose end is not under the next event.
    const free = await page.locator(".satrain-db-tg-event").evaluateAll((all) =>
      all.findIndex((el) => {
        const end = el.querySelector(".satrain-db-tg-resize");
        const r = end?.getBoundingClientRect();
        return r && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === end;
      }),
    );
    expect(free).toBeGreaterThanOrEqual(0);
    const event = page.locator(".satrain-db-tg-event").nth(free);
    was = await label(event);
    at = await center(event.locator(".satrain-db-tg-resize"));
    await finger(page, at, { x: at.x, y: at.y + 12 }, 0);
    await until(event, was);
  });

  test(`hour grid: a resting finger down an empty day creates a timed item (${lang})`, async ({
    page,
  }) => {
    await open(page, `?timed&view=calendar${q}`);
    const event = page.locator(".satrain-db-tg-event");
    await expect(event.first()).toBeVisible();
    const count = await event.count();
    const scroll = page.locator(".satrain-db-tg-scroll");
    await scroll.scrollIntoViewIfNeeded();
    const view = await box(scroll);
    const col = await box(page.locator(".satrain-db-tg-col").nth(1));
    const from = { x: col.left + col.width / 2, y: view.top + 60 };
    await finger(page, from, { x: from.x, y: from.y + 96 });
    await expect(event).toHaveCount(count + 1);
  });
}

for (const rtl of [false, true])
  test(`on a phone nothing is drawn over anything else and the tools are one row inside the block, New beside the name (${rtl ? "ar" : "en"})`, async ({
    page,
  }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await open(page, `?view=list${rtl ? "&rtl" : ""}`);
      const block = await box(page.locator(".satrain-db"));
      const add = page.locator(".satrain-db-new");
      const search = page.locator(".satrain-db-search");
      for (const el of [add, search, page.locator(".satrain-db-tabs").first()]) {
        const at = await box(el);
        expect(at.left, `inside the block at ${width}`).toBeGreaterThanOrEqual(block.left - 1);
        expect(at.right, `inside the block at ${width}`).toBeLessThanOrEqual(block.right + 1);
      }
      const name = await center(page.locator(".satrain-db__title"));
      expect(Math.abs((await center(add)).y - name.y)).toBeLessThan(4);
      const tools = page.locator(".satrain-db-toolbar__tools > .satrain-btn:not(.satrain-db-new)");
      for (const tool of await tools.all())
        expect(Math.abs((await center(tool)).y - (await center(search)).y)).toBeLessThan(4);
      expect(await crossing(page, ".satrain-db-list__title, .satrain-db-list__prop")).toEqual([]);
      await expect(page.locator(".satrain-db-list__prop").first()).toBeVisible();

      await open(page, `?view=calendar${rtl ? "&rtl" : ""}`);
      const days = ".satrain-db-cal-wd, .satrain-db-cal-num";
      expect(await crossing(page, days)).toEqual([]);
    }
  });

for (const view of ["table", "board", "list", "gallery", "calendar", "timeline", "chart"])
  test(`the ${view} view does not make the page scroll sideways on a phone`, async ({ page }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await open(page, `?view=${view}`);
      await expect(page.locator(".satrain-db")).toBeVisible();
      expect(await pageScrollsSideways(page), `${view} at ${width}`).toBe(false);
    }
  });

test("the line under the header runs below the checkbox too", async ({ page }) => {
  await open(page);
  const covered = await page.locator(".satrain-db-row--head").evaluate((row) => {
    const line = row.getBoundingClientRect().bottom - 1;
    return [...row.children].filter((cell) => cell.getBoundingClientRect().bottom > line + 0.01)
      .length;
  });
  expect(covered).toBe(0);
});

for (const lang of ["en", "ar"])
  test(`EC-DBX-91 a finger writes in a link field and follows the link beside it (${lang})`, async ({
    page,
  }) => {
    await page.route("https://example.com/**", (r) => r.abort());
    await page.goto(`/database.html?own&diagnostics${lang === "ar" ? "&rtl" : ""}`);
    await page.waitForFunction(() => window.__satrain?.["db"] !== undefined);
    const address = "https://example.com/a/very/long/path/to/a/page?with=parameters";
    await page.evaluate((url) => {
      const fields = [
        { id: "name", name: "Name", type: "text" },
        { id: "url", name: "Site", type: "url" },
        { id: "stars", name: "Stars", type: "rating" },
      ];
      window.__satrain?.["db"]?.setContent({
        type: "doc",
        content: [
          { type: "paragraph" },
          {
            type: "database",
            attrs: {
              databaseId: "links",
              viewId: "v",
              data: {
                schema: {
                  name: "Links",
                  fields,
                  views: [
                    {
                      id: "v",
                      name: "Table",
                      type: "table",
                      visibleFields: ["name", "url", "stars"],
                    },
                  ],
                },
                rows: [
                  {
                    id: "r",
                    values: { name: "One", url, stars: 2 },
                    order: 1,
                    createdAt: 0,
                    updatedAt: 0,
                  },
                ],
              },
            },
          },
        ],
      } as never);
    }, address);
    const pages: string[] = [];
    page.context().on("page", (p) => pages.push(p.url()));
    const cell = page.locator('.satrain-db-td[data-cell="0:1"]');
    await cell.locator("a").scrollIntoViewIfNeeded();
    await page.touchscreen.tap(...at(await center(cell)));
    const field = cell.locator("input");
    await expect(field).toBeFocused();
    await expect(field).toHaveValue(address);
    expect(pages, "the tap follows nothing").toEqual([]);
    expect(await field.evaluate((el) => el.scrollLeft), "its start is in sight").toBe(0);
    const go = cell.getByRole("link");
    expect((await box(go)).width).toBeGreaterThanOrEqual(44);
    await page.touchscreen.tap(...at(await center(go)));
    // A busy computer can take seconds to tell of a new tab.
    await expect.poll(() => pages.length, { timeout: 20_000 }).toBe(1);
    await field.fill("https://example.org");
    await field.press("Enter");
    await expect(cell).toHaveText("https://example.org");
    // Stars: one tap makes the cell the current one, the next gives them; far enough apart, and nothing moves.
    const stars = page.locator('.satrain-db-td[data-cell="0:2"]');
    await stars.scrollIntoViewIfNeeded();
    const place = async (l: Locator): Promise<number> => Math.round((await center(l)).x);
    const before = await place(stars.locator(".satrain-db-star").nth(3));
    await page.touchscreen.tap(...at(await center(stars)));
    const fourth = stars.locator(".satrain-db-stars__one").nth(3);
    expect(await place(fourth)).toBe(before);
    expect((await box(fourth)).width).toBeGreaterThanOrEqual(24);
    await page.touchscreen.tap(...at(await center(fourth)));
    await expect(stars.locator(".satrain-db-star[data-on]")).toHaveCount(4);
  });

test("EC-DBX-116 the words of every entry of the menu of a field begin in one line", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/database.html?view=table");
  await page.locator(".satrain-db-th button[aria-haspopup=menu]").nth(1).tap();
  const items = page.getByRole("menu").locator("[role^=menuitem]");
  await expect(items.filter({ hasText: "Summary" })).toBeVisible();
  const starts = await items.evaluateAll((all) =>
    all.map((item) => {
      const words = document.createTreeWalker(item, NodeFilter.SHOW_TEXT).nextNode();
      const range = document.createRange();
      if (words) range.selectNodeContents(words);
      return Math.round(range.getBoundingClientRect().left);
    }),
  );
  expect(new Set(starts).size, starts.join()).toBe(1);
});

test("EC-DBX-117 the picture of a number field keeps clear of the arrow of its menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/database.html?view=table");
  const head = page.locator('.satrain-db-th[data-type="number"]').first();
  await head.scrollIntoViewIfNeeded();
  const gap = await head.evaluate((th) => {
    const field = th.querySelector(".satrain-db-field-icon")?.getBoundingClientRect();
    const arrow = th.querySelector(".satrain-db-th__menu svg")?.getBoundingClientRect();
    return field && arrow ? arrow.left - field.right : Number.NaN;
  });
  expect(gap).toBeGreaterThanOrEqual(4);
});

test("EC-DBX-122 nothing of a long form shows below its buttons in the sheet of a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto("/database.html?view=table");
  const add = page.locator(".satrain-db-th-add").first();
  await add.scrollIntoViewIfNeeded();
  await add.tap();
  await page.getByRole("button", { name: /^Type/ }).tap();
  await page.getByRole("menuitemradio", { name: "Formula" }).tap();
  const under = page.locator(".satrain-db-dialog__actions");
  await expect(page.locator(".satrain-db-formula")).toBeVisible();
  const gap = (): Promise<number> =>
    under.evaluate((el) => {
      const sheet = el.closest(".satrain-dock-body");
      return sheet ? sheet.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom : 99;
    });
  expect(await gap()).toBeLessThanOrEqual(0.5);
  await under.evaluate((el) => el.closest(".satrain-dock-body")?.scrollTo(0, 9999));
  expect(await gap()).toBeLessThanOrEqual(0.5);
});
