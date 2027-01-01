import { expect, type Locator, type Page, test } from "@playwright/test";
import { box, settled } from "./helpers.ts";

const TITLE = "Book the room";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
});

async function open(page: Page, query = ""): Promise<void> {
  await page.goto(`/database.html${query}`);
  await expect(page.locator(".satrain-database .satrain-db-tabs").first()).toBeVisible();
}

const count = (page: Page): Locator => page.locator(".satrain-db__count");
/** What has the focus, by the row it belongs to and what it says. */
const focused = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "nothing";
    return el.getAttribute("aria-label") ?? el.textContent ?? "";
  });

/** Press on the center of `from`, move to the center of `to` (moved by `dx`, `dy`), release. */
async function drag(page: Page, from: Locator, to: Locator, dx = 0, dy = 0): Promise<void> {
  const a = await box(from);
  const b = await box(to);
  await page.mouse.move(a.left + a.width / 2, a.top + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.left + b.width / 2 + dx, b.top + b.height / 2 + dy, { steps: 8 });
  await page.mouse.up();
}

const undo = (page: Page): Promise<void> => page.keyboard.press("ControlOrMeta+z");
const redo = (page: Page): Promise<void> => page.keyboard.press("ControlOrMeta+Shift+z");

for (const view of ["table", "board", "list", "gallery", "calendar", "timeline", "chart"]) {
  test(`EC-DBX-66 New in the ${view} makes one row, shows it and starts on its name`, async ({
    page,
  }) => {
    await open(page, `?view=${view}`);
    await page.locator(".satrain-db-new").click();
    await expect(page.locator("input:focus, textarea:focus")).toHaveCount(1);
    await page.keyboard.type(TITLE);
    await page.keyboard.press("Enter");
    await expect(count(page)).toHaveText("7");
    await expect(page.getByText(TITLE).first()).toBeVisible();
    // The new thing has the focus, and its keys work: one undo takes the name back, the next one the row.
    if (view === "chart") await expect(page.locator(".satrain-db-page__in")).toBeFocused();
    else await expect.poll(() => focused(page)).toContain(TITLE);
    await undo(page);
    await expect(page.getByText(TITLE)).toHaveCount(0);
    await undo(page);
    await expect(count(page)).toHaveText("6");
  });
}

test("EC-DBX-66 New in a calendar on another month or week lands there, and in today's when it is in view", async ({
  page,
}) => {
  await open(page, "?view=calendar");
  const cell = page.locator(".satrain-db-cal-day", {
    has: page.locator(".satrain-db-cal-event:not(.satrain-db-lift)", { hasText: "Untitled" }),
  });
  await page.locator(".satrain-db-new").click();
  await page.keyboard.press("Escape");
  await expect(cell).toHaveAttribute("data-today", "");
  await undo(page);
  await expect(cell).toHaveCount(0);
  await page.getByRole("button", { name: "Next" }).click();
  await page.locator(".satrain-db-new").click();
  await page.keyboard.press("Escape");
  await expect(cell).toHaveCount(1);
  await expect(cell.locator(".satrain-db-cal-num")).toHaveText("1");
  await expect(cell).not.toHaveAttribute("data-out", "");
});

test("EC-DBX-66 New on a board starts a card in its first column", async ({ page }) => {
  await open(page, "?view=board");
  const first = page.locator(".satrain-db-column").first();
  await expect(first.locator(".satrain-db-card")).toHaveCount(3);
  await page.locator(".satrain-db-new").click();
  await expect(first.locator(".satrain-db-card input:focus")).toHaveCount(1);
});

test("a search that finds nothing keeps the view, and one press shows all again", async ({
  page,
}) => {
  for (const view of ["table", "calendar", "chart"]) {
    await open(page, `?view=${view}`);
    await page.getByRole("searchbox").click();
    await page.keyboard.type("nothing like it");
    await expect(page.getByText("No rows match.")).toBeVisible();
    if (view === "table") await expect(page.locator(".satrain-db-th").first()).toBeVisible();
    await page.getByRole("button", { name: "Show all" }).click();
    await expect(page.getByText("No rows match.")).toHaveCount(0);
    await expect(count(page), view).toHaveText("6");
  }
});

test("EC-DBX-66 a key held or pressed again on New makes no empty rows", async ({ page }) => {
  for (const view of ["table", "board", "list", "gallery", "calendar", "timeline", "chart"]) {
    await open(page, `?view=${view}`);
    const button = page.locator(".satrain-db-new");
    await button.evaluate((el: HTMLElement) => {
      for (let i = 0; i < 4; i++) el.click();
    });
    await expect(page.locator("input:focus, textarea:focus")).toHaveCount(1);
    await expect(count(page), view).toHaveText("7");
  }
});

test("EC-DBX-67 a dropped card has the focus: undo and redo work at once (board)", async ({
  page,
}) => {
  await open(page, "?view=board");
  const columns = page.locator(".satrain-db-column");
  const name = "Set up the deploy pipeline";
  const card = (n: number): Locator =>
    columns.nth(n).locator(".satrain-db-card:not(.satrain-db-lift)", { hasText: name });
  await drag(page, card(0), columns.nth(1).locator(".satrain-db-card").first());
  await expect(card(1)).toBeFocused();
  await undo(page);
  await expect(card(0)).toBeFocused();
  await redo(page);
  await expect(card(1)).toBeFocused();
});

test("EC-DBX-67 a dropped event has the focus: undo and redo work at once (calendar month and week)", async ({
  page,
}) => {
  await open(page, "?view=calendar");
  const name = "Set up the deploy pipeline";
  const event = page.locator(".satrain-db-cal-event:not(.satrain-db-lift)", { hasText: name });
  const day = (n: string): Locator =>
    page.locator(".satrain-db-cal-day:not([data-out])", {
      has: page.locator(".satrain-db-cal-num", { hasText: new RegExp(`^${n}$`) }),
    });
  await drag(page, event, day("12"));
  await expect(
    day("12").locator(".satrain-db-cal-event:not(.satrain-db-lift)", { hasText: name }),
  ).toBeFocused();
  await undo(page);
  await expect(
    day("9").locator(".satrain-db-cal-event:not(.satrain-db-lift)", { hasText: name }),
  ).toBeFocused();
  await redo(page);
  await expect(
    day("12").locator(".satrain-db-cal-event:not(.satrain-db-lift)", { hasText: name }),
  ).toBeFocused();
});

test("EC-DBX-67 a dropped bar has the focus: undo works at once (timeline)", async ({ page }) => {
  await open(page, "?view=timeline");
  const bar = page.locator(".satrain-db-tl-bar").nth(1);
  const at = (await box(bar)).left;
  await drag(page, bar, bar, 120);
  await expect(bar).toBeFocused();
  await expect.poll(async () => (await box(bar)).left).toBeGreaterThan(at + 60);
  await undo(page);
  await expect.poll(async () => (await box(bar)).left).toBe(at);
  await expect(bar).toBeFocused();
});

for (const [view, item, title] of [
  ["list", ".satrain-db-list__row:not(.satrain-db-lift)", ".satrain-db-list__title"],
  ["gallery", ".satrain-db-card:not(.satrain-db-lift)", ".satrain-db-card__title"],
] as const)
  test(`EC-DBX-67 a moved item has the focus: undo works at once (${view})`, async ({ page }) => {
    await open(page, `?view=${view}`);
    const titles = page.locator(item).locator(title);
    const before = await titles.allInnerTexts();
    await drag(page, titles.nth(0), titles.nth(2), 0, 8);
    await expect.poll(async () => (await titles.allInnerTexts())[0]).not.toBe(before[0]);
    await expect(page.locator(item, { hasText: before[0] ?? "" })).toBeFocused();
    await undo(page);
    // The page keeps the order it was drawn in until a row leaves the window: read the places, not the elements.
    await expect
      .poll(async () => (await box(titles.filter({ hasText: before[0] ?? "" }))).top)
      .toBeLessThan((await box(titles.filter({ hasText: before[1] ?? "" }))).bottom);
    await expect(page.locator(item, { hasText: before[0] ?? "" })).toBeFocused();
  });

test("EC-DBX-67 a moved row, column and board column keep the focus (table, board)", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: /^Sort/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Remove/ })
    .first()
    .click();
  const names = page.locator('.satrain-db-body .satrain-db-td[data-cell$=":0"]');
  await expect(names.nth(1)).toContainText("Design the home screen"); // the rows' own order is there
  await settled(page); // and they have slid to their places
  const before = await names.allInnerTexts();
  await names.first().hover();
  await drag(page, page.locator(".satrain-db-grip").first(), names.nth(2), 0, 10);
  await expect(page.locator('.satrain-db-td[data-cell="2:0"]')).toBeFocused();
  await expect(page.locator('.satrain-db-td[data-cell="2:0"]')).toHaveText(before[0] ?? "");
  await undo(page);
  await expect(page.locator('.satrain-db-td[data-cell="0:0"]')).toHaveText(before[0] ?? "");
  const heads = page.locator(".satrain-db-th__label");
  await drag(page, heads.nth(1), heads.nth(2));
  await expect(heads.nth(2)).toBeFocused();
  await expect(heads.nth(2)).toContainText("Status");

  await open(page, "?view=board");
  const column = page.locator(".satrain-db-column");
  await column.first().hover();
  await drag(page, page.locator(".satrain-db-column__grip").first(), column.nth(1), 60);
  await expect(column.nth(1).locator(".satrain-db-column__grip")).toBeFocused();
  await expect(column.nth(1)).toContainText("To do");
});

test("EC-DBX-67 deleting with the keys goes on to a neighbor, and undo brings the row back", async ({
  page,
}) => {
  for (const [view, item] of [
    ["list", ".satrain-db-list__row"],
    ["gallery", ".satrain-db-card"],
    ["board", ".satrain-db-card"],
    ["calendar", ".satrain-db-cal-event:not(.satrain-db-lift)"],
  ] as const) {
    await open(page, `?view=${view}`);
    await page.locator(item).first().focus();
    await page.keyboard.press("Delete");
    await expect(count(page), view).toHaveText("5");
    await expect(page.locator(`${item}:focus`), view).toHaveCount(1);
    await undo(page);
    await expect(count(page), view).toHaveText("6");
  }
});

test("EC-DBX-68 Esc goes up one step at a time: name, cell, block; Enter goes back in", async ({
  page,
}) => {
  await open(page);
  await page.locator(".satrain-db-new").click();
  await page.keyboard.type(TITLE);
  await page.keyboard.press("Enter");
  const cell = page.locator('.satrain-db-td[data-cell="6:0"]');
  await expect(cell).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(cell.locator("input")).toBeFocused();
  await page.keyboard.type(" now");
  await page.keyboard.press("Escape"); // the name is as it was, and its cell has the focus
  await expect(cell).toBeFocused();
  await expect(cell).toHaveText(TITLE);
  await page.keyboard.press("Escape"); // the block is selected in the page
  const block = page.locator(".satrain-database");
  await expect(block).toHaveAttribute("data-selected", "");
  await expect(cell).not.toBeFocused();
  await page.keyboard.press("Enter");
  await expect(cell).toBeFocused();
});

test("EC-DBX-69 one ring while a name is typed, and none is cut (table, board, list, gallery)", async ({
  page,
}) => {
  for (const view of ["table", "board", "list", "gallery"]) {
    await open(page, `?view=${view}`);
    await page.locator(".satrain-db-new").click();
    const input = page.locator("input.satrain-db-cell-input:focus");
    await expect(input).toHaveCount(1);
    const own = await input.evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.boxShadow, s.outlineStyle, s.borderTopWidth];
    });
    expect(own, view).toEqual(["none", "none", "0px"]);
    const around = await input.evaluate((el) => {
      const s = getComputedStyle(
        el.closest(".satrain-db-td, .satrain-db-card, .satrain-db-list__row") ?? el,
      );
      return s.boxShadow !== "none" || (s.outlineStyle !== "none" && s.outlineWidth !== "0px");
    });
    expect(around, view).toBe(true);
  }
});

test("EC-DBX-69 a name in the other script stays where names stand, while it is typed and after", async ({
  page,
}) => {
  for (const [view, shown] of [
    ["table", ".satrain-db-td[data-title] .satrain-db-cell"],
    ["board", ".satrain-db-card__title"],
    ["list", ".satrain-db-list__title"],
    ["gallery", ".satrain-db-card__title"],
  ] as const) {
    await open(page, `?view=${view}&rtl`);
    await page.locator(".satrain-db-new").click();
    await page.keyboard.type(TITLE);
    expect(
      await page
        .locator("input.satrain-db-cell-input:focus")
        .evaluate((el) => getComputedStyle(el).textAlign),
      view,
    ).toBe("right");
    await page.keyboard.press("Enter");
    const text = page.locator(shown, { hasText: TITLE });
    const edge = await text.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return el.getBoundingClientRect().right - range.getBoundingClientRect().right;
    });
    expect(edge, view).toBeLessThan(4);
  }
});

test("EC-DBX-70 a filter with nothing chosen yet is not shown as one", async ({ page }) => {
  await open(page);
  const button = page.getByRole("button", { name: "Filter", exact: true });
  await button.click();
  await page.getByRole("menuitem", { name: "Due" }).click();
  await expect(page.getByRole("dialog").first()).toBeVisible();
  await expect(button).not.toHaveAttribute("data-active", "");
  await expect(page.locator(".satrain-db-active__chip")).toHaveCount(0);
  await expect(page.locator(".satrain-db-dirty")).toHaveCount(0);
  await page.getByText("Huda answers questions every morning at 9:30.").click();
  await button.click(); // what was never filled in is gone
  await expect(page.getByRole("menuitem", { name: "Due" })).toBeVisible();
});

test("EC-DBX-71 a sum stands under its own column as soon as its number is in view", async ({
  page,
}) => {
  await open(page);
  const away = page.locator(".satrain-db-sum-away");
  await expect(away).toBeVisible();
  const scroller = page.locator(".satrain-db-scroll");
  const sum = page.locator(".satrain-db-td--sum[data-sum]");
  const number = sum.locator(".satrain-db-sum__value");
  // Just far enough for the number to stand in the table's area, not for the whole column.
  const past = (await box(number)).right - (await box(scroller)).right + 2;
  await scroller.evaluate((el, by) => {
    el.scrollLeft += by;
  }, past);
  await expect(away).toHaveCount(0);
  await expect(number).toBeInViewport({ ratio: 1 });
  await expect(sum).toHaveText(/18\.5/);
});

for (const [view, name] of [
  ["table", '.satrain-db-td[data-cell="6:0"]'],
  ["board", ".satrain-db-card__title"],
  ["list", ".satrain-db-list__title"],
  ["gallery", ".satrain-db-card__title"],
  ["calendar", ".satrain-db-event"],
  ["timeline", ".satrain-db-timeline"],
  ["chart", ".satrain-db-page textarea"],
] as const)
  test(`EC-DBX-89 what is typed before a slow store has made the row goes into its name (${view})`, async ({
    page,
  }) => {
    await open(page, `?slow=300&view=${view}`);
    await expect(count(page)).toHaveText("6");
    await page.locator(".satrain-db-new").click();
    await page.keyboard.type("Bokk", { delay: 20 });
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("ok the room", { delay: 40 });
    await expect(page.locator("input:focus, textarea:focus")).toHaveValue("Book the room");
    await page.keyboard.press("Enter");
    await expect(page.locator(name).filter({ hasText: "Book the room" })).toHaveCount(1);
    await expect(count(page)).toHaveText("7");
  });

for (const view of ["table", "board", "list", "gallery", "calendar", "timeline"]) {
  test(`EC-DBX-119 Esc right after New in the ${view} leaves the name before it is there, and undo takes the row back`, async ({
    page,
  }) => {
    await open(page, `?view=${view}&slow=250`);
    await expect(count(page)).toHaveText("6");
    await page.locator(".satrain-db-new").click();
    await page.keyboard.press("Escape");
    await expect(count(page)).toHaveText("7");
    await expect
      .poll(() =>
        page.evaluate(() => document.activeElement?.closest(".satrain-database") !== null),
      )
      .toBe(true);
    await expect(page.locator(".satrain-database :is(input, textarea):focus")).toHaveCount(0);
    await undo(page);
    await expect(count(page)).toHaveText("6");
  });
}

for (const view of ["table", "board", "list", "gallery"]) {
  test(`EC-DBX-120 Esc in a name of the ${view} ends the writing and stays on that row`, async ({
    page,
  }) => {
    await open(page, `?view=${view}`);
    await page.locator(".satrain-db-new").click();
    await page.keyboard.type(TITLE);
    await page.keyboard.press("Escape");
    await expect(page.getByText(TITLE)).toHaveCount(0);
    await expect(page.locator(".satrain-database :is([data-row], [data-row] *):focus")).toHaveCount(
      1,
    );
    await undo(page);
    await expect(count(page)).toHaveText("6");
  });
}

test("EC-DBX-123 undo pressed while the first letters and Esc still wait for the name comes after them", async ({
  page,
}) => {
  await open(page, "?view=list");
  // The computer is busy: what is only put off for a moment comes later than the next key.
  await page.evaluate(() => {
    const later = window.setTimeout.bind(window);
    Object.assign(window, { setTimeout: (run: () => void, ms = 200) => later(run, ms) });
  });
  await page.locator(".satrain-db-new").click();
  await page.keyboard.type(TITLE);
  await page.keyboard.press("Escape");
  await undo(page);
  await expect(count(page)).toHaveText("6");
  await expect(page.getByText(TITLE)).toHaveCount(0);
  await expect(page.locator(".satrain-database :is(input, textarea):focus")).toHaveCount(0);
});
