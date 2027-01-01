import { expect, type Locator, type Page, test } from "@playwright/test";

/** A row opened as a page, with no `onOpenRow` from the host. */
const open = async (page: Page, query: string): Promise<void> => {
  await page.goto(`/database.html${query}`);
  await expect(page.locator(".satrain-db")).toBeVisible();
};
const dialog = (page: Page): Locator => page.locator(".satrain-db-page");

test("EC-DBX-56 a card opens its page; what is edited there is saved, undone and seen in the view", async ({
  page,
}) => {
  await open(page, "?view=board");
  const card = page.locator(".satrain-db-card", { hasText: "Design the home screen" });
  await card.click();
  await expect(dialog(page)).toBeVisible();
  const title = dialog(page).getByRole("textbox", { name: "Name" });
  await expect(title).toHaveValue("Design the home screen");
  await title.fill("Design the start screen");
  await title.press("Enter");
  await expect(
    page.locator(".satrain-db-board .satrain-db-card", { hasText: "Design the start screen" }),
  ).toHaveCount(1);
  // The status is changed on the page: the card is in the other column behind it.
  await dialog(page).getByRole("button", { name: "Edit Status" }).click();
  await page.getByRole("option", { name: "Done" }).click();
  const done = page.locator(".satrain-db-column", { hasText: "Done" });
  await expect(done.locator(".satrain-db-card", { hasText: "start screen" })).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(dialog(page)).toHaveCount(0);
  // The focus is where it was: on the card, and undo works from there.
  await expect(page.locator(".satrain-db-card:focus")).toContainText("Design the start screen");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(done.locator(".satrain-db-card", { hasText: "start screen" })).toHaveCount(0);
});

test("EC-DBX-56 the page goes through the rows of the view, and a deleted row's page shows the next one", async ({
  page,
}) => {
  await open(page, "?view=list");
  const names = await page.locator(".satrain-db-list__title").allInnerTexts();
  await page.locator(".satrain-db-list__row").first().press("Enter");
  const title = dialog(page).getByRole("textbox", { name: "Name" });
  await expect(title).toHaveValue(names[0] ?? "");
  await expect(dialog(page).getByRole("status")).toHaveText(`1 of ${names.length}`);
  await page.keyboard.press("Alt+ArrowDown");
  await expect(title).toHaveValue(names[1] ?? "");
  await dialog(page).getByRole("button", { name: "Previous row" }).click();
  await expect(title).toHaveValue(names[0] ?? "");
  await dialog(page).getByRole("button", { name: "Row actions" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(title).toHaveValue(names[1] ?? "");
  await expect(dialog(page).getByRole("status")).toHaveText(`1 of ${names.length - 1}`);
  await dialog(page).getByRole("button", { name: "Close" }).click();
  await expect(dialog(page)).toHaveCount(0);
});

test("EC-DBX-57 a dragged card keeps its size under the pointer, the others make room, and it lands on its place", async ({
  page,
}) => {
  await open(page, "?view=board");
  const card = (name: string): Locator =>
    page.locator(".satrain-db-board .satrain-db-card", { hasText: name });
  const from = await card("Set up the deploy").boundingBox();
  const to = await card("Review pricing").boundingBox();
  if (!from || !to) throw new Error("no boxes");
  await page.mouse.move(from.x + 40, from.y + 14);
  await page.mouse.down();
  await page.mouse.move(to.x + 40, to.y + 10, { steps: 12 });
  const copy = page.locator(".satrain-db-lift");
  const place = page.locator(".satrain-db-drop--card");
  await expect(place).toBeVisible();
  const lifted = await copy.boundingBox();
  // Under the pointer, at the spot where it was pressed.
  expect(Math.abs((lifted?.x ?? 0) - to.x)).toBeLessThan(2);
  expect(Math.abs((lifted?.y ?? 0) - (to.y - 4))).toBeLessThan(2);
  expect(Math.abs((lifted?.height ?? 0) - from.height)).toBeLessThan(1);
  // The card below it has moved down by the height of the open place.
  await expect
    .poll(async () => (await card("Review pricing").boundingBox())?.y ?? 0)
    .toBeGreaterThan(to.y + from.height - 2);
  const goal = await place.boundingBox();
  await page.mouse.up();
  await expect(copy).toHaveCount(0);
  const landed = await card("Set up the deploy").boundingBox();
  expect(Math.abs((landed?.y ?? 0) - (goal?.y ?? 0))).toBeLessThan(1);
  await expect(place).toHaveCount(0);
});

test("EC-DBX-58 the menu of a card opens with a right click and says where the card can go", async ({
  page,
}) => {
  await open(page, "?view=board");
  const card = page.locator(".satrain-db-card", { hasText: "Review pricing" });
  await card.click({ button: "right" });
  const menu = page.getByRole("menu", { name: "Row actions" });
  await expect(menu.locator('[role^="menuitem"]')).toContainText([
    "Open",
    "Duplicate",
    "Delete",
    "To do",
    "In progress",
    "Done",
  ]);
  await menu.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect(card).toHaveCount(2);
});

test("EC-DBX-56 all of a value is its button: what is in it lets a press through, its links alone take one", async ({
  page,
}) => {
  await open(page, "?view=board");
  await page.locator(".satrain-db-card").first().click();
  await expect(dialog(page)).toBeVisible();
  const seen = await dialog(page).evaluate((el) =>
    [...el.querySelectorAll(".satrain-db-page__edit")].flatMap((button) =>
      [...(button.parentElement?.children ?? [])]
        .filter((other) => other !== button)
        .map((other) => ({
          link: other.matches(".satrain-db-link"),
          presses: getComputedStyle(other).pointerEvents,
          position: getComputedStyle(other).position,
        })),
    ),
  );
  expect(seen.length).toBeGreaterThan(2);
  for (const { link, presses, position } of seen) {
    expect(presses).toBe(link ? "auto" : "none");
    if (link) expect(position).toBe("relative"); // over the button
  }
});
