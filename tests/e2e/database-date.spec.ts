import { expect, type Locator, type Page, test } from "@playwright/test";
import { box, settled } from "./helpers.ts";

/** The date editor of a table cell (the fixture's today is Mar 10, 2026; Due is its fourth column, and what it sorts by). */
const cell = (page: Page, title: string): Locator =>
  page.locator("[role=row]", { hasText: title }).locator('.satrain-db-td[data-cell$=":3"]');
const picker = (page: Page): Locator => page.getByRole("dialog", { name: "Due" });

test("EC-DBX-61 a date is typed on the cell or picked from the month; Esc changes nothing", async ({
  page,
}) => {
  await page.goto("/database.html?view=table");
  const due = cell(page, "Write the spec");
  const before = await due.innerText();
  await due.click();
  await page.keyboard.press("Enter");
  await expect(picker(page).getByRole("textbox")).toBeFocused();
  // The value stays in its cell while the panel is open.
  await expect(due).toContainText(before);
  await page.keyboard.press("Escape");
  await expect(picker(page)).toHaveCount(0);
  await expect(due).toHaveText(before);
  await expect(due).toBeFocused();

  // Typing on the cell starts the editor with it; Enter takes it and goes on to the next row.
  await page.keyboard.type("mar 25");
  await page.keyboard.press("Enter");
  await expect(due).toHaveText("Mar 25, 2026");
  await expect(page.locator('.satrain-db-td[data-cell$=":3"]:focus')).toHaveCount(1);

  // What cannot be read is marked and stays.
  await page.keyboard.type("soon");
  await page.keyboard.press("Enter");
  await expect(picker(page).getByRole("textbox")).toHaveAttribute("aria-invalid", "true");
  await page.keyboard.press("Escape");

  // A day of the month is the answer.
  await cell(page, "Accessibility review").dblclick();
  await picker(page).getByRole("button", { name: "Next month" }).click();
  await picker(page)
    .getByRole("button", { name: /April 2, 2026/ })
    .click();
  await expect(picker(page)).toHaveCount(0);
  await expect(cell(page, "Accessibility review")).toHaveText("Apr 2, 2026");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cell(page, "Accessibility review")).not.toHaveText("Apr 2, 2026");
});

test("EC-DBX-61 the arrows walk through the days, across months, and Enter takes the day", async ({
  page,
}) => {
  await page.goto("/database.html?view=table");
  await cell(page, "Write the spec").dblclick();
  await expect(picker(page).getByRole("textbox")).toBeFocused();
  await picker(page).locator('.satrain-due-pop__day[tabindex="0"]').focus();
  await page.keyboard.press("PageDown"); // no wait: the next keys come before the next frame
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await expect(picker(page).locator(".satrain-due-pop__day:focus")).toHaveAttribute(
    "data-day",
    "2026-04-09",
  );
  await page.keyboard.press("Enter");
  await expect(cell(page, "Write the spec")).toHaveText("Apr 9, 2026");
});

test("EC-DBX-61 a press beside the date editor takes a time that was typed", async ({ page }) => {
  await page.goto("/database.html?timed&view=table");
  await cell(page, "Write the spec").dblclick();
  const time = picker(page).getByRole("textbox", { name: "Time" }).first();
  await time.fill("5:30 pm");
  await page.locator("h1").first().click();
  await expect(picker(page)).toHaveCount(0);
  await expect(cell(page, "Write the spec")).toContainText("5:30 PM");
});

test("EC-DBX-61 an event changes its date and color in its card, which stays open for the next change", async ({
  page,
}) => {
  await page.goto("/database.html?view=calendar");
  await page.locator(".satrain-db-cal-event", { hasText: "Set up the deploy pipeline" }).click();
  const card = page.getByRole("dialog", { name: "Edit event" });
  for (const day of ["2026-03-12", "2026-03-18"]) {
    await card.getByRole("button", { name: "Edit Due" }).click();
    await picker(page).locator(`[data-day="${day}"]`).click();
    await expect(picker(page)).toHaveCount(0);
    await expect(card).toContainText(`Mar ${Number(day.slice(-2))}, 2026`);
  }
  await card.getByRole("button", { name: "Edit Status" }).click();
  await page.getByRole("option", { name: "Done" }).click();
  await expect(
    page.locator(".satrain-db-cal-event", { hasText: "Set up the deploy pipeline" }),
  ).toHaveAttribute("data-tint", "green");
  // Esc closes what is on top first, then the card.
  await card.getByRole("button", { name: "Edit Due" }).click();
  await page.keyboard.press("Escape");
  await expect(card).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card).toHaveCount(0);
});

test.describe("on a phone", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
  test("EC-DBX-61 the month opens without the keyboard, inside the screen", async ({ page }) => {
    await page.goto("/database.html?view=calendar");
    await page.locator(".satrain-db-cal-event", { hasText: "Set up the deploy" }).tap();
    await page.getByRole("button", { name: "Edit Due" }).tap();
    await expect(picker(page).locator(".satrain-due-pop__day:focus")).toHaveCount(1);
    const box = await picker(page).boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual(0);
    expect((box?.x ?? 0) + (box?.width ?? 999)).toBeLessThanOrEqual(390);
  });
  test("EC-DBX-128 the cell being edited stays in sight above the sheet", async ({ page }) => {
    await page.goto("/database.html?view=table");
    const due = page.locator('[role=row][data-row] .satrain-db-td[data-cell$=":3"]').last();
    // At the lower edge of the screen, where the sheet comes.
    await due.evaluate((el) => el.scrollIntoView({ block: "end", inline: "center" }));
    await due.tap();
    await expect(picker(page)).toBeVisible();
    const sheet = page.locator(".satrain-dock");
    // At rest: while it rises it covers nothing yet.
    await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
    await settled(page);
    const [row, over] = [await box(due), await box(sheet)];
    expect(row.top).toBeGreaterThanOrEqual(0);
    expect(row.top + row.height).toBeLessThanOrEqual(over.top);
    // Closed, the page is as long as before.
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(page.locator('[style*="--satrain-list-room"]')).toHaveCount(0);
  });
  test("EC-DBX-63 rows are picked from the row's menu; the boxes take the place of the handles", async ({
    page,
  }) => {
    await page.goto("/database.html?view=table");
    await expect(page.locator("[data-row] .satrain-db-pick input").first()).toBeHidden();
    await page.getByRole("button", { name: "Row actions" }).first().tap();
    await page.getByRole("menuitem", { name: "Select row" }).tap();
    const boxes = page.locator("[data-row] .satrain-db-pick input");
    await expect(boxes.first()).toBeChecked();
    await expect(page.locator(".satrain-db-row__more").first()).toBeHidden();
    await boxes.nth(1).tap();
    await expect(boxes.nth(1)).toBeChecked();
  });
});
