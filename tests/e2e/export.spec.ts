import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("EC-DCX-06 DOCX round trip in a real browser (Blob, CompressionStream-free store path, editor schema)", async ({
  page,
}) => {
  await page.goto("/export.html");
  await expect(page.locator("[contenteditable=true]").first()).toBeVisible();
  const save = async (row: string) => {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      (async () => {
        await page.getByRole("button", { name: "File" }).click();
        await page.getByRole("menuitem", { name: row }).click();
      })(),
    ]);
    return file.path();
  };
  const surface = page.locator("[contenteditable=true]").first();
  const word = await save("Save as Word");
  // An empty page, so that everything below can only come from the file.
  await page.evaluate(() => window.__satrain?.["doc"]?.setContent({ type: "doc", content: [] }));
  await expect(surface).not.toContainText("Forty trees");
  await page.getByLabel("Word file").setInputFiles(word);
  await expect(page.getByLabel("status")).toHaveText("opened");
  // The imported document replaced the content: same structure in the live editor.
  await expect(surface.locator("h1")).toHaveText("The orchard in autumn");
  await expect(surface.locator("ul li")).toHaveCount(2);
  await expect(surface.locator("ol li")).toHaveCount(2);
  await expect(surface.locator("a")).toHaveAttribute("href", "https://example.com");
  await expect(surface.locator("td", { hasText: "Apple" })).toBeVisible();
  const exported = await page.evaluate(() => window.__exported);
  expect(exported?.bytes).toBeGreaterThan(1500);
  expect(exported?.losses).toEqual([]);
  expect(readFileSync(await save("Save the table as CSV"), "utf8")).toContain("Apple,22,October");
});
