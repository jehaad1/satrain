import { expect, type Locator, type Page, test } from "@playwright/test";
import { box } from "./helpers.ts";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
});

const cell = (page: Page, at: string): Locator => page.locator(`.satrain-db-td[data-cell="${at}"]`);
const line = (page: Page, up: boolean): Promise<void> =>
  page.evaluate((on) => window.__line?.(on), up);
declare global {
  interface Window {
    __line?: (up: boolean) => void;
    __seen?: string[];
  }
}

async function write(page: Page, at: string, words: string): Promise<void> {
  await cell(page, at).dblclick();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(words);
  await page.keyboard.press("Enter");
}

test("EC-DBX-74 words a store refuses stay, are counted, and are saved on request or given up", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/database.html?down=save");
  const old = await cell(page, "2:0").innerText();
  await write(page, "1:0", "Kept words");
  await expect(page.getByText("1 change is not saved")).toBeVisible();
  await expect(cell(page, "1:0")).toHaveText("Kept words");
  await page.setViewportSize({ width: 1200, height: 420 }); // the end of the database is below the window
  await expect(page.getByText("1 change is not saved")).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 1200, height: 900 });
  await write(page, "2:0", "Other words");
  await expect(page.getByText("2 changes are not saved")).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("2 changes are not saved")).toBeVisible(); // still away
  await page.getByRole("button", { name: "Discard" }).click();
  await expect(cell(page, "2:0")).toHaveText(old);
  await write(page, "1:0", "Kept words");
  await expect(page.getByText("1 change is not saved")).toBeVisible();
  await line(page, true);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("not saved")).toHaveCount(0);
  await expect(cell(page, "1:0")).toHaveText("Kept words");
  expect(errors).toEqual([]);
});

test("EC-DBX-74 a network that comes back saves by itself what was refused", async ({ page }) => {
  await page.goto("/database.html?down=save&view=board");
  const from = await box(page.locator(".satrain-db-card").first());
  const column = page.locator(".satrain-db-column").nth(1);
  const to = await box(column);
  await page.mouse.move(from.left + 40, from.top + 14);
  await page.mouse.down();
  await page.mouse.move(to.left + 60, to.top + 70, { steps: 8 });
  await page.mouse.up();
  await expect(column.locator(".satrain-db-card")).toHaveCount(3);
  await expect(page.getByText("1 change is not saved")).toBeVisible();
  await line(page, true);
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(page.getByText("not saved")).toHaveCount(0);
  await expect(column.locator(".satrain-db-card")).toHaveCount(3);
});

test("EC-DBX-75 with a slow store nothing jumps back: words, a width, a drop", async ({ page }) => {
  /** Every text or state `what` had, from now on. */
  const watch = (what: string): Promise<void> =>
    page.evaluate((source) => {
      const read = new Function(`return ${source}`) as () => unknown; // as-ok: the test's own expression
      const seen: string[] = [];
      window.__seen = seen;
      const frame = (): void => {
        const now = String(read());
        if (seen[seen.length - 1] !== now) seen.push(now);
        requestAnimationFrame(frame);
      };
      frame();
    }, what);
  const seen = (): Promise<string[] | undefined> => page.evaluate(() => window.__seen);
  const settle = (): Promise<void> => page.waitForTimeout(1200); // twice what the store takes

  await page.goto("/database.html?slow=500");
  await expect(cell(page, "1:0")).toBeVisible();
  await cell(page, "1:0").dblclick();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("New words");
  await watch(`document.querySelector('[data-cell="1:0"]').innerText.trim()`);
  await page.keyboard.press("Enter");
  await settle();
  expect((await seen())?.filter((s) => s !== "")).toEqual(["New words"]);

  const head = page.locator(".satrain-db-th").nth(1);
  const edge = await box(head);
  await page.mouse.move(edge.right - 1, edge.top + 10);
  await page.mouse.down();
  await page.mouse.move(edge.right + 59, edge.top + 10, { steps: 4 });
  const wide = Math.round(edge.width + 60);
  // The last move of the pointer is drawn with the next frame.
  await expect.poll(async () => Math.round((await box(head)).width)).toBe(wide);
  await watch(`Math.round(document.querySelectorAll(".satrain-db-th")[1].offsetWidth)`);
  await page.mouse.up();
  await settle();
  expect(await seen()).toEqual([String(wide)]);

  await page.goto("/database.html?slow=500&view=board");
  const column = page.locator(".satrain-db-column").nth(1);
  await expect(column.locator(".satrain-db-card")).toHaveCount(2);
  const from = await box(page.locator(".satrain-db-card").first());
  const to = await box(column);
  await page.mouse.move(from.left + 40, from.top + 14);
  await page.mouse.down();
  await page.mouse.move(to.left + 60, to.top + 70, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator(".satrain-db-lift")).toHaveCount(0, { timeout: 450 }); // before the store has answered
  await watch(
    `[...document.querySelectorAll(".satrain-db-column")].map((c) => [...c.querySelectorAll(".satrain-db-card__title")].map((t) => t.innerText)).join("|")`,
  );
  await settle();
  expect(await seen()).toHaveLength(1);
  await expect(column.locator(".satrain-db-card")).toHaveCount(3);
});

test("EC-DBX-76 a database that does not load says so and loads when asked again", async ({
  page,
}) => {
  await page.goto("/database.html?down=load&slow=50");
  await expect(page.getByText("Could not load this database.")).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText("Could not load this database.")).toBeVisible();
  await line(page, true);
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(cell(page, "0:0")).toBeVisible();
});

test("EC-DBX-76 bars stand where the rows will be, never an empty table with a New button", async ({
  page,
}) => {
  await page.goto("/database.html?slow=700");
  await expect(page.locator(".satrain-db-tabs")).toBeVisible(); // the schema is here, the rows are not
  await expect(page.locator(".satrain-db-skeleton")).toBeVisible();
  await expect(page.locator(".satrain-db-grid")).toHaveCount(0);
  await expect(cell(page, "0:0")).toBeVisible();
  await expect(page.locator(".satrain-db-skeleton")).toHaveCount(0);
});

test("EC-DBX-76 a database nobody has used yet: every view is ready for the first row", async ({
  page,
}) => {
  for (const view of ["table", "board", "list", "gallery", "calendar", "timeline", "chart"]) {
    await page.goto(`/database.html?empty&view=${view}`);
    await page.locator(".satrain-db-new").click();
    await page.keyboard.type("First");
    await page.keyboard.press("Enter");
    await expect(page.locator(".satrain-db__count"), view).toHaveText("1");
  }
  await page.goto("/database.html?empty&readonly");
  await expect(page.getByText("No rows yet.")).toBeVisible();
});

for (const view of ["table", "board", "calendar"])
  test(`EC-DBX-79 the wheel over a ${view} scrolls the page: at once when all of it is seen, else after its last row`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 420 });
    await page.goto(`/database.html?view=${view}`);
    const at = page.locator(".satrain-database .satrain-db-tabs").first();
    await expect(at).toBeVisible();
    const b = await box(at);
    await page.mouse.move(b.left + 200, b.bottom + 60);
    await expect(async () => {
      await page.mouse.wheel(0, 300);
      expect(await page.evaluate(() => scrollY)).toBeGreaterThan(50);
    }).toPass();
  });

test("EC-DBX-79 the wheel over the text scrolls the page", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 420 });
  await page.goto("/");
  const line = page.locator(".satrain-prose p").first();
  await expect(line).toBeVisible();
  const b = await box(line);
  await page.mouse.move(b.left + 40, b.top + 8);
  await expect(async () => {
    await page.mouse.wheel(0, 300);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(50);
  }).toPass();
});

test("EC-DBX-87 a wheel over an open list never moves the page under it", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 420 });
  await page.goto("/database.html?view=table");
  await page.locator('.satrain-db-td[data-type="select"]').first().dblclick();
  const panel = page.locator(".satrain-popover").last();
  const list = panel.locator(".satrain-db-picker__list");
  await expect(list).toBeVisible();
  const before = await page.evaluate(() => scrollY);
  const wheelOver = async (what: Locator): Promise<number> => {
    const b = await box(what);
    await page.mouse.move(b.left + b.width / 2, b.top + b.height / 2);
    for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 300);
    await page.waitForTimeout(300);
    return page.evaluate(() => scrollY);
  };
  // Everything in it fits; over the field, which never scrolls; and at the end of a list that does scroll.
  expect(await list.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  expect(await wheelOver(list)).toBe(before);
  expect(await wheelOver(panel.locator("input").first())).toBe(before);
  await list.evaluate((el) => {
    (el as HTMLElement).style.maxBlockSize = "60px";
  });
  // WebKit scrolls on a thread of its own, which hears of the new height with the next frames.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 100))),
  );
  expect(await wheelOver(list)).toBe(before);
  expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
});

for (const rtl of [false, true])
  test(`EC-DBX-127 the line of today goes under the names of the rows (${rtl ? "ar" : "en"})`, async ({
    page,
  }) => {
    await page.goto(`/database.html?view=timeline&rows=30&dated${rtl ? "&rtl" : ""}`);
    const name = page.locator(".satrain-db-tl-label").nth(1);
    await expect(name).toBeVisible();
    const today = page.locator(".satrain-db-tl-today");
    const [at, column] = [await box(today), await box(name)];
    const by = at.left - (column.left + column.width / 2);
    await page.locator(".satrain-db-tl-scroll").evaluate((el, x) => el.scrollBy(x, 0), by);
    await expect.poll(async () => Math.abs((await box(today)).left - at.left + by)).toBeLessThan(2);
    const withLine = await name.screenshot();
    await today.evaluate((el) => el.style.setProperty("visibility", "hidden"));
    expect((await name.screenshot()).equals(withLine)).toBe(true);
  });
