import { expect, type Page, test } from "@playwright/test";

/** A phone: a coarse pointer and a narrow screen. Whether its keyboard really stays needs a real one; it does as long as a field has the focus at every moment. */
const PHONE = { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } };

async function open(page: Page, query = ""): Promise<void> {
  await page.goto(`/database.html?view=table${query}`);
  await expect(page.locator('.satrain-db-body [data-cell="0:0"]')).toBeVisible();
}

/** The names from top to bottom; the one that is being written stands in brackets. */
const names = (page: Page): Promise<string[]> =>
  page.locator(".satrain-db-body .satrain-db-row").evaluateAll((rows) =>
    rows
      .map((r) => ({
        top: r.getBoundingClientRect().top,
        cell: r.querySelector('[data-cell$=":0"]'),
      }))
      .sort((a, b) => a.top - b.top)
      .map(({ cell }) => {
        const field = cell?.querySelector("input");
        return field ? `[${field.value}]` : (cell?.textContent ?? "");
      }),
  );

const field = (page: Page) => page.locator(".satrain-db-body input.satrain-db-cell-input");
/** Sort by the name, by pressing the head of its column. */
async function sortByName(page: Page, press: "tap" | "click"): Promise<void> {
  await page.getByRole("columnheader").nth(1).getByRole("button").first()[press]();
  await expect.poll(async () => (await names(page))[0]).toBe("Accessibility review");
}

test.describe("on a phone", () => {
  test.use(PHONE);
  test.skip(({ browserName }) => browserName === "firefox", "no phone mode in Firefox");

  for (const rtl of [false, true])
    test(`EC-DBX-108 Return writes the next name at once, and the keyboard stays (${rtl ? "ar" : "en"})`, async ({
      page,
    }) => {
      await open(page, rtl ? "&rtl" : "");
      const before = await names(page);
      await page.locator('[data-cell="0:0"]').tap();
      await expect(field(page)).toBeFocused();
      // When the page is drawn and no field has the focus, a phone puts its keyboard away.
      await page.evaluate(() => {
        const gaps: string[] = [];
        const look = (): void => {
          if (!document.activeElement?.matches("input")) gaps.push("no field");
          requestAnimationFrame(look);
        };
        look();
        Object.assign(window, { __gaps: gaps });
      });
      for (const name of ["Muscat", "Nizwa", "Sur"]) {
        await page.keyboard.type(name);
        await page.keyboard.press("Enter");
        await expect(field(page)).toBeFocused();
      }
      expect(await names(page)).toEqual([
        "Muscat",
        "Nizwa",
        "Sur",
        `[${before[3]}]`,
        ...before.slice(4),
      ]);
      expect(await page.evaluate(() => (window as { __gaps?: string[] }).__gaps)).toEqual([]);
      // The old name is taken, so typing replaces it; Esc leaves it as it was.
      await page.keyboard.press("Escape");
      expect(await names(page)).toEqual(["Muscat", "Nizwa", "Sur", ...before.slice(3)]);
    });

  test("EC-DBX-108 Return in the last row ends the writing and keeps the name", async ({
    page,
  }) => {
    await open(page);
    await page.locator('[data-cell="5:0"]').tap();
    await page.keyboard.type("Salalah");
    await page.keyboard.press("Enter");
    await expect(field(page)).toHaveCount(0);
    expect((await names(page))[5]).toBe("Salalah");
    await expect(page.locator('[data-cell="5:0"]')).toBeFocused();
  });

  test("EC-DBX-109 in a sorted table Return goes to the name that stood below, not to the one after it", async ({
    page,
  }) => {
    await open(page);
    await sortByName(page, "tap");
    await page.locator('[data-cell="0:0"]').tap();
    await expect(field(page)).toHaveValue("Accessibility review");
    await page.keyboard.type("Zakat");
    await page.keyboard.press("Enter"); // the row goes to the end of the table
    await expect.poll(async () => (await names(page)).at(-1)).toBe("Zakat");
    await expect(field(page)).toHaveValue("Design the home screen");
    await expect(field(page)).toBeFocused();
  });

  test("EC-DBX-109 a store that answers late does not take the field away from the word being typed", async ({
    page,
  }) => {
    await open(page, "&slow=400");
    await sortByName(page, "tap");
    await page.locator('[data-cell="0:0"]').tap();
    await page.keyboard.type("Zakat");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Board mee");
    await expect.poll(async () => (await names(page)).at(-1)).toBe("Zakat"); // the first row went away under the finger
    await page.keyboard.type("ting");
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue("Board meeting");
    await page.keyboard.press("Enter");
    await expect.poll(() => names(page)).toContain("Board meeting");
    expect(await names(page)).toContain("[Review pricing]");
  });
});

test.describe("with a keyboard", () => {
  test.use({ viewport: { width: 1200, height: 900 } });

  test("EC-DBX-109 the mark stays with its row when a new name sorts it away: Tab goes on in it, Return below where it stood", async ({
    page,
  }) => {
    await open(page);
    await sortByName(page, "click");
    const mark = page.locator('.satrain-db-body [role=gridcell][tabindex="0"]');
    await page.locator('[data-cell="0:0"]').dblclick();
    await page.keyboard.type("Zakat");
    await page.keyboard.press("Tab");
    await expect(mark).toBeFocused();
    await expect(mark).toHaveAttribute("data-cell", "5:1");
    await page.locator('[data-cell="0:0"]').dblclick();
    await page.keyboard.type("Zoo");
    await page.keyboard.press("Enter");
    await expect(mark).toBeFocused();
    await expect(mark).toHaveText("Review pricing");
  });

  test("EC-DBX-109 with a slow store the keys work right after Return", async ({ page }) => {
    await open(page, "&slow=600");
    await page.locator('[data-cell="0:0"]').dblclick();
    await page.keyboard.type("One");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Two");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Three");
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await names(page)).slice(0, 3)).toEqual(["One", "Two", "Three"]);
  });
});
