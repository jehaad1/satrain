import { expect, type Page, test } from "@playwright/test";

/** The database table as a spreadsheet: several cells at once (docs/internals/database.md §4). */
const cell = (page: Page, row: number, col: number) =>
  page.locator(`.satrain-db-td[data-cell="${row}:${col}"]`);
const middle = async (page: Page, row: number, col: number) => {
  const b = await cell(page, row, col).boundingBox();
  if (!b) throw new Error(`no cell ${row}:${col}`);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

/** The permission to read the clipboard is Chromium's; WebKit does not know its name and needs none for the keys. */
test.beforeEach(async ({ context, browserName }) => {
  if (browserName === "chromium")
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
});

test("EC-DBX-53 cells are selected by dragging and with Shift, copied, pasted, cleared and filled", async ({
  page,
  browserName,
}) => {
  await page.goto("/database.html?view=table&rows=40");
  const from = await middle(page, 1, 0);
  const to = await middle(page, 3, 1);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
  await expect(page.locator(".satrain-db-td[data-in-range]")).toHaveCount(6);
  await expect(cell(page, 1, 0)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+c");
  const names = await Promise.all([1, 2, 3].map((r) => cell(page, r, 0).innerText()));
  if (browserName === "chromium")
    await expect
      .poll(
        async () => (await page.evaluate(() => navigator.clipboard.readText())).split("\n").length,
      )
      .toBe(3);
  await cell(page, 8, 0).click();
  const before = await cell(page, 8, 0).innerText();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(cell(page, 9, 0)).toContainText(names[1]?.split("\n")[0] ?? "?");
  await expect(page.locator(".satrain-db-td[data-in-range]")).toHaveCount(6);
  // One paste, one undo.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cell(page, 8, 0)).toHaveText(before);
  // Shift and the arrows; Esc lets go of the cells and stays in the table.
  await cell(page, 5, 1).click();
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.locator(".satrain-db-td[data-in-range]")).toHaveCount(4);
  await page.keyboard.press("ControlOrMeta+d");
  await expect(cell(page, 6, 1)).toHaveText(await cell(page, 5, 1).innerText());
  await page.keyboard.press("Delete");
  await expect(cell(page, 5, 1)).toHaveText("");
  await expect(cell(page, 6, 2)).toHaveText("");
  await page.keyboard.press("Escape");
  await expect(page.locator(".satrain-db-td[data-in-range]")).toHaveCount(0);
  await expect(cell(page, 5, 1)).toBeFocused();
});

test("EC-DBX-55 the keys keep working when the current cell is scrolled away, and bring it back", async ({
  page,
}) => {
  await page.goto("/database.html?view=table&rows=300");
  await cell(page, 7, 0).click();
  for (let i = 0; i < 6; i++) await page.keyboard.press("ArrowRight");
  await expect(cell(page, 7, 6)).toBeFocused();
  await expect(cell(page, 7, 6)).toBeInViewport({ ratio: 0.9 });
  await page.locator(".satrain-db-scroll").evaluate((el) => {
    el.scrollTop = 5000;
  });
  await expect(cell(page, 150, 0)).toBeAttached();
  await expect(cell(page, 7, 6)).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(cell(page, 8, 6)).toBeFocused();
  await expect(cell(page, 8, 6)).toBeInViewport();
});

test("picked rows get one value at once from the bar, and Delete removes them as one step", async ({
  page,
}) => {
  await page.goto("/database.html?view=table");
  for (const n of [1, 2])
    await page.getByRole("checkbox", { name: "Select row" }).nth(n).check({ force: true });
  const bar = page.getByRole("toolbar", { name: "Selected rows" });
  await expect(bar).toContainText("2 rows");
  await bar.getByRole("button", { name: "Set" }).click();
  await page.getByRole("menuitem", { name: "Status" }).click();
  await page.keyboard.type("Done");
  await page.keyboard.press("Enter");
  await expect(cell(page, 1, 1)).toHaveText("Done");
  await expect(cell(page, 2, 1)).toHaveText("Done");
  await bar.getByRole("button", { name: "Delete" }).click();
  await expect(page.locator(".satrain-db-td[data-cell$=':0']")).toHaveCount(4);
  await expect(bar).toHaveCount(0);
  await cell(page, 0, 0).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator(".satrain-db-td[data-cell$=':0']")).toHaveCount(6);
});
