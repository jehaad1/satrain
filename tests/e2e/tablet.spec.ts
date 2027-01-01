import { devices, expect, type Locator, type Page, test } from "@playwright/test";
import { box, settled } from "./helpers.ts";

// A tablet has the docked bar of a phone, and what opens from it is a panel beside the bar and not a sheet.
const { defaultBrowserType: _browser, ...tablet } = devices["iPad Pro 11"];
test.use(tablet);

async function write(page: Page, rtl: boolean): Promise<{ text: Locator; bar: Locator }> {
  await page.goto(`/hosts.html?in=page${rtl ? "&rtl" : ""}`);
  const text = page.locator(".satrain-prose[contenteditable=true]").first();
  await text.locator("> p").first().tap();
  const bar = page.locator(".satrain-mobile-toolbar:not([data-leaving])");
  await expect(bar).toBeVisible();
  await settled(page);
  return { text, bar };
}

/** The buttons of the bar that open a list, by name; the grip opens the menu of the block, which stands at the block. */
const openers = (bar: Locator): Promise<string[]> =>
  bar
    .locator("button[aria-haspopup=menu]:not(.satrain-grip)")
    .evaluateAll((all) => all.map((b) => b.getAttribute("aria-label") ?? ""));

for (const rtl of [false, true])
  test(`EC-MOB-27 every list of the docked bar opens on a tablet, over the bar, and gives the text back${rtl ? ", Arabic" : ""}`, async ({
    page,
  }) => {
    const { text, bar } = await write(page, rtl);
    const visit = async (): Promise<number> => {
      const names = await openers(bar);
      for (const name of names) {
        await bar.getByRole("button", { name, exact: true }).tap();
        const list = page.locator(".satrain-menu[data-ready]:not([data-leaving])");
        await expect(list).toBeVisible();
        await settled(page);
        await expect(bar).toBeVisible();
        const [l, b] = [await box(list), await box(bar)];
        const root = await page.evaluate(() => innerWidth);
        expect(l.top).toBeGreaterThanOrEqual(0);
        expect(l.left).toBeGreaterThanOrEqual(0);
        expect(l.right).toBeLessThanOrEqual(root);
        expect(l.bottom).toBeLessThanOrEqual(b.top + 1);
        const rows = await list
          .locator(".satrain-menu-item")
          .evaluateAll((all) => all.map((r) => r.getBoundingClientRect().height));
        for (const row of rows) expect(row, name).toBeGreaterThanOrEqual(44);
        await page.keyboard.press("Escape");
        await expect(list).toHaveCount(0);
        await expect(text).toBeFocused();
        await expect(bar).toBeVisible();
      }
      return names.length;
    };
    expect(await visit()).toBeGreaterThanOrEqual(3);
    await text.locator("td").first().tap();
    await expect(bar).toHaveAttribute("data-context", "table");
    expect(await visit()).toBeGreaterThanOrEqual(1);
  });

test("EC-MOB-27 a choice in a list of the bar of a tablet is made where the caret is, and writing goes on there", async ({
  page,
}) => {
  const { text, bar } = await write(page, false);
  await bar.getByRole("button", { name: "Insert block" }).tap();
  await page.getByRole("menuitem", { name: "Quote", exact: true }).tap();
  await expect(text).toBeFocused();
  await expect(bar).toBeVisible();
  await page.keyboard.type("after the first line");
  await expect(text.locator("blockquote")).toHaveText("after the first line");
});
