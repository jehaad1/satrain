import { expect, type Locator, type Page, test } from "@playwright/test";

const DAY = 86_400_000;

/** The day of the calendar an event stands in, as its number. */
const dayOf = (event: Locator): Promise<number> =>
  event.evaluate((el) => Number(el.closest<HTMLElement>("[data-day]")?.dataset["day"]));

async function open(page: Page, query: string, first: string): Promise<Locator> {
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto(`/database.html?${query}`);
  const found = page.locator(first).first();
  await expect(found).toBeVisible();
  return found;
}

for (const lang of ["en", "ar"]) {
  const rtl = lang === "ar" ? "&rtl" : "";

  test(`EC-DBX-113 Right is wider for a column and later for an event, whichever way the page runs (${lang})`, async ({
    page,
  }) => {
    const edge = await open(page, `view=table${rtl}`, ".satrain-db-th__resize");
    await expect(page.locator(".satrain-db").first()).toHaveCSS("direction", rtl ? "rtl" : "ltr");
    const width = Number(await edge.getAttribute("aria-valuenow"));
    await edge.focus();
    await page.keyboard.press("Alt+ArrowRight");
    await expect(edge).toHaveAttribute("aria-valuenow", String(width + 16));

    const names: readonly [string, string][] = [
      [`view=calendar${rtl}`, ".satrain-db-cal-event:not(.satrain-db-lift)"],
      [`timed&view=calendar${rtl}`, ".satrain-db-tg-event"],
    ];
    for (const [query, selector] of names) {
      await open(page, query, selector);
      const title = lang === "ar" ? "كتابة المواصفات" : "Write the spec";
      const event = page.locator(selector).filter({ hasText: title });
      const day = await dayOf(event);
      await event.focus();
      await page.keyboard.press("Alt+ArrowRight");
      await expect.poll(() => dayOf(event), query).toBe(day + DAY);
      await page.keyboard.press("Alt+ArrowLeft");
      await expect.poll(() => dayOf(event), query).toBe(day);
    }

    const bar = await open(page, `view=timeline${rtl}`, ".satrain-db-tl-bar");
    // Against the line of today: the days before the first bar are drawn anew when that bar moves.
    const start = (): Promise<number> =>
      bar.evaluate((el) => {
        const from = (e: Element | null): number =>
          e instanceof HTMLElement ? Number.parseFloat(e.style.insetInlineStart) : Number.NaN;
        return from(el) - from(el.ownerDocument.querySelector(".satrain-db-tl-today"));
      });
    const from = await start();
    await bar.focus();
    await page.keyboard.press("Alt+ArrowRight");
    await expect.poll(start).toBeGreaterThan(from);
  });
}

test("EC-DBX-124 on an Arabic keyboard Ctrl+D fills down, Ctrl+Z takes it back and Ctrl+A picks all", async ({
  page,
}) => {
  await open(page, "view=table&rtl", "[role=gridcell]");
  const press = (key: string, code: string): Promise<void> =>
    page.evaluate(
      ([k, c]) => {
        const init = { key: k, code: c, ctrlKey: true, bubbles: true, cancelable: true };
        document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", init));
      },
      [key, code] as const,
    );
  const cell = (row: number): Locator => page.locator(`.satrain-db-td[data-cell="${row}:1"]`);
  const [first, second] = [await cell(0).innerText(), await cell(1).innerText()];
  expect(second).not.toBe(first);
  await cell(0).click();
  await page.keyboard.press("Shift+ArrowDown");
  await press("ي", "KeyD");
  await expect(cell(1)).toHaveText(first);
  await press("ئ", "KeyZ");
  await expect(cell(1)).toHaveText(second);
  await press("ش", "KeyA");
  await expect(page.locator(".satrain-db-bulk")).toBeVisible();
});
