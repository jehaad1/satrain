import { expect, type Page, test } from "@playwright/test";

const APPS = { html: 3011, vue: 3012, svelte: 3013 } as const;
const text = (page: Page) => page.locator(".satrain-prose[contenteditable=true]");

for (const [name, port] of Object.entries(APPS)) {
  test.describe(name, () => {
    let problems: string[] = [];
    test.beforeEach(async ({ page }) => {
      problems = [];
      page.on("pageerror", (e) => problems.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error" || m.type() === "warning") problems.push(m.text());
      });
      await page.goto(`http://localhost:${port}`, { waitUntil: "networkidle" });
      await expect(text(page).locator("h1")).toHaveText("A note");
    });
    test.afterEach(() => expect(problems).toEqual([]));

    test("a person writes and the app has the text", async ({ page }) => {
      await text(page).locator("p").last().click();
      await page.keyboard.press("ControlOrMeta+ArrowDown");
      await page.keyboard.press("Enter");
      await page.keyboard.type("/bull");
      await page.keyboard.press("Enter");
      await page.keyboard.type("Typed by a person");
      if (name === "html") {
        await page.getByRole("button", { name: "Save" }).click();
        await expect(page.locator("output")).toHaveText(/Saved \d{3,} characters/);
      } else await expect(page.locator("pre")).toContainText("Typed by a person");
      await expect(text(page).locator("ul li")).toHaveText("Typed by a person");
    });

    if (name === "html") return;

    test("the app changes the theme, clears it, hides it and shows it again", async ({ page }) => {
      await page.getByRole("button", { name: "Theme" }).click();
      await expect(page.locator(".satrain-root").first()).toHaveAttribute(
        "data-satrain-theme",
        "dark",
      );
      await text(page).locator("p").last().click();
      await page.keyboard.type("Kept. ");
      await page.getByRole("button", { name: "Hide" }).click();
      await expect(page.locator(".satrain-root")).toHaveCount(0);
      await page.getByRole("button", { name: "Show" }).click();
      await expect(text(page)).toContainText("Kept.");
      await page.getByRole("button", { name: "Clear", exact: true }).click();
      await expect(text(page)).toHaveText("");
      await expect(page.locator("pre")).toHaveText("");
    });
  });
}
