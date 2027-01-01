import { expect, type Page, test } from "@playwright/test";

/** Databases with no adapter: they live in the document (docs/internals/database.md §1). */
const cell = (page: Page, row: number, col: number) =>
  page.locator(`.satrain-db-td[data-cell="${row}:${col}"]`);
const stored = (page: Page) =>
  page.evaluate(() => {
    const editor = (window as never as { __satrain: Record<string, { getJSON(): unknown }> })
      .__satrain["db"];
    const doc = editor?.getJSON() as {
      content: { type: string; attrs?: { data?: { schema: { name: string }; rows: unknown[] } } }[];
    };
    const data = doc.content.find((n) => n.type === "database")?.attrs?.data;
    return { name: data?.schema.name, rows: JSON.stringify(data?.rows ?? []) };
  });

test("EC-DBX-51 a database from the slash menu works at once and is saved with the document", async ({
  page,
}) => {
  await page.goto("/database.html?own&diagnostics");
  await page.locator(".ProseMirror").click();
  await page.keyboard.type("/database");
  await page.getByRole("option", { name: "Database", exact: true }).click();
  const name = page.getByRole("textbox", { name: "Database name" });
  await expect(name).toBeFocused();
  await name.fill("Books");
  await page.keyboard.press("Enter");
  // Naming it leads straight to the first cell.
  await expect(cell(page, 0, 0)).toBeFocused();
  await page.keyboard.type("Dune");
  await page.keyboard.press("Enter");
  await expect(cell(page, 1, 0)).toBeFocused();
  await expect(cell(page, 0, 0)).toHaveText(/Dune/);
  await expect.poll(async () => (await stored(page)).name).toBe("Books");
  await expect.poll(async () => (await stored(page)).rows).toContain("Dune");
  // Undo inside the database is its own, and the document hears of it.
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await stored(page)).rows).not.toContain("Dune");
});

test("EC-DBX-51 chosen with Enter, the new database waits for its name too, and has no tint once entered", async ({
  page,
}) => {
  await page.goto("/bare.html?full&db");
  await page.locator(".ProseMirror").getByText("Old fort", { exact: true }).click();
  await page.mouse.move(2, 2); // the pointer is not over the block: nothing else lets the keys in
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/database");
  await expect(page.getByRole("option", { name: "Database", exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Database name" })).toBeFocused();
  await page.keyboard.type("Books");
  await page.keyboard.press("Enter");
  await expect(cell(page, 0, 0)).toBeFocused();
  // A panel of a cell has the focus: the block is not a selected block for that.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page.getByPlaceholder("Find or create an option")).toBeFocused();
  const block = page.locator(".satrain-database");
  await expect(block).toHaveCSS("box-shadow", "none");
  await page.keyboard.press("Escape");
  await expect(cell(page, 0, 1)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(block).not.toHaveCSS("box-shadow", "none");
});

test("EC-DBX-52 a press on a cell of a selected block lands on that cell", async ({ page }) => {
  await page.goto("/database.html?view=table");
  await cell(page, 0, 0).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".satrain-database")).toHaveAttribute("data-selected", "");
  const box = await cell(page, 2, 0).boundingBox();
  if (!box) throw new Error("no cell");
  await page.mouse.move(box.x + 90, box.y + 12, { steps: 4 });
  await page.mouse.down();
  await page.mouse.up();
  await expect(cell(page, 2, 0)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(cell(page, 2, 0).getByRole("textbox")).toBeFocused();
});
