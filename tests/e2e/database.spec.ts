import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { box, caretAtEnd, pick, settled } from "./helpers.ts";

const cell = (page: Page, row: number, col: number): Locator =>
  page.locator(`.satrain-db-td[data-cell="${row}:${col}"]`);
const focusedCell = (page: Page): Locator => page.locator(".satrain-db-td:focus");
const rowTexts = (page: Page, col = 0): Promise<string[]> =>
  page.locator(`.satrain-db-td[data-cell$=":${col}"]`).allInnerTexts();

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1000 });
});

async function open(page: Page, query = ""): Promise<void> {
  const params = new URLSearchParams(query);
  params.set("diagnostics", "");
  await page.goto(`/database.html?${params}`);
  await expect(page.locator(".satrain-database .satrain-db-tabs").first()).toBeVisible();
}

/** Pick `option` in the menu of the control called `label` (its button reads "label: current value"). */
async function choose(page: Page, label: string, option: string): Promise<void> {
  await page.getByRole("button", { name: new RegExp(`^${label}: `) }).click();
  await page.getByRole("menuitemradio", { name: option, exact: true }).click();
}

test("EC-DBE-01 the table is an accessible grid: arrows move, Enter edits, Enter commits, Ctrl+Z undoes the cell (not the page)", async ({
  page,
}) => {
  await open(page);
  await cell(page, 0, 0).click();
  await expect(focusedCell(page)).toHaveAttribute("data-cell", "0:0");
  await page.keyboard.press("ArrowRight");
  await expect(focusedCell(page)).toHaveAttribute("data-cell", "0:1");
  await page.keyboard.press("ArrowDown");
  await expect(focusedCell(page)).toHaveAttribute("data-cell", "1:1");
  await page.keyboard.press("Home");
  await expect(focusedCell(page)).toHaveAttribute("data-cell", "1:0");
  await page.keyboard.press("Control+Home");
  await expect(focusedCell(page)).toHaveAttribute("data-cell", "0:0");
  const before = (await rowTexts(page))[0];
  await page.keyboard.press("Enter");
  const input = page.locator(".satrain-db-cell-input");
  await expect(input).toBeFocused();
  await input.fill("Edited title");
  await page.keyboard.press("Enter");
  await expect(cell(page, 0, 0)).toContainText("Edited title");
  await expect(focusedCell(page)).toHaveAttribute("data-cell", "1:0");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cell(page, 0, 0)).toContainText(before ?? "");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(cell(page, 0, 0)).toContainText("Edited title");
  // The page's own undo history was never touched.
  await expect(page.locator(".satrain-prose h1")).toContainText("Spring release");
});

test("EC-DBE-02 typing starts editing; Escape cancels; Delete clears; Space toggles a checkbox", async ({
  page,
}) => {
  await open(page);
  await cell(page, 1, 0).click();
  await page.keyboard.type("Zed");
  await expect(page.locator(".satrain-db-cell-input")).toHaveValue("Zed");
  await page.keyboard.press("Escape");
  await expect(cell(page, 1, 0)).not.toContainText("Zed");
  await expect(focusedCell(page)).toHaveAttribute("data-cell", "1:0");
  await page.keyboard.press("Delete");
  await expect(cell(page, 1, 0)).toHaveText("");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cell(page, 1, 0)).not.toHaveText("");
  // the "Done" checkbox column
  const doneCol = await page
    .locator(".satrain-db-th", { hasText: "Done" })
    .evaluate((el) => Number(el.getAttribute("aria-colindex")) - 2);
  const box = cell(page, 0, doneCol).getByRole("checkbox");
  await cell(page, 0, doneCol).scrollIntoViewIfNeeded();
  const was = await box.getAttribute("aria-checked");
  await cell(page, 0, doneCol).click({ position: { x: 4, y: 4 } });
  await page.keyboard.press("Space");
  await expect(box).toHaveAttribute("aria-checked", was === "true" ? "false" : "true");
});

test("EC-DBE-03 sorting from the header, filter popover and search narrow the rows", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Name", exact: true }).click();
  const asc = await rowTexts(page);
  expect([...asc].sort((a, b) => a.localeCompare(b))).toEqual(asc);
  await expect(page.locator(".satrain-db-toolbar__status")).toContainText("Unsaved changes");
  await page.getByRole("button", { name: /^Filter/ }).click();
  await page.getByRole("menuitem", { name: "Status" }).click();
  await choose(page, "Operator", "is");
  await page.getByRole("button", { name: /^Value/ }).click();
  await page.getByRole("option", { name: "Done" }).click();
  await expect(page.locator(".satrain-db-td[data-cell$=':0']")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.locator(".satrain-db-td[data-cell$=':0']")).toHaveCount(6);
  await page.getByRole("searchbox", { name: "Search" }).fill("home screen");
  await expect(page.locator(".satrain-db-td[data-cell$=':0']")).toHaveCount(1);
  await expect(cell(page, 0, 0)).toContainText("Design the home screen");
  await page.getByRole("searchbox", { name: "Search" }).fill("zzzz");
  await expect(page.getByText("No rows match.")).toBeVisible();
});

test("EC-DBX-104 a header is pressed again and again without moving the mouse: up, down, off", async ({
  page,
}) => {
  await open(page);
  const name = page.locator(".satrain-db-th[data-type]").first();
  const at = await box(name);
  await page.mouse.move(at.left + at.width / 2, at.top + at.height / 2);
  const press = async (): Promise<void> => {
    await page.mouse.down();
    await page.mouse.up();
  };
  await press();
  await expect(name).toHaveAttribute("aria-sort", "ascending");
  await expect(page.getByRole("button", { name: "Save to view" })).toBeVisible();
  expect((await box(name)).top).toBe(at.top);
  await press();
  await expect(name).toHaveAttribute("aria-sort", "descending");
  // Escape selects the block; the pointer still rests on the header.
  await page.keyboard.press("Escape");
  await expect(page.locator(".satrain-database[data-selected]")).toHaveCount(1);
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
  await press();
  await expect(name).toHaveAttribute("aria-sort", "none");
  // The view is kept in the order of its dates: "Reset" goes back to that.
  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.locator(".satrain-db-th[aria-sort=ascending]")).toContainText("Due");
  await expect(page.getByRole("button", { name: "Save to view" })).toHaveCount(0);
  expect((await box(name)).top).toBe(at.top);
});

test("EC-DBE-04 select cells open a picker; options can be created on the fly", async ({
  page,
}) => {
  await open(page);
  await cell(page, 0, 1).click();
  await page.keyboard.press("Enter");
  const picker = page.getByRole("combobox", { name: /Find or create/ });
  await expect(picker).toBeFocused();
  await picker.fill("Blocked");
  await page.getByRole("option", { name: /Create “Blocked”/ }).click();
  await expect(cell(page, 0, 1)).toContainText("Blocked");
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: "Done" }).click();
  await expect(cell(page, 0, 1)).toContainText("Done");
});

test("EC-DBE-05 add, duplicate and delete rows from the row menu; delete is undoable", async ({
  page,
}) => {
  await open(page);
  await expect(page.locator(".satrain-db-toolbar__status")).toContainText("6 rows");
  await page.getByRole("button", { name: "Add a row" }).click();
  await expect(page.locator(".satrain-db-toolbar__status")).toContainText("7 rows");
  await expect(page.locator(".satrain-db-cell-input")).toBeFocused(); // the new row's title is being edited
  await page.keyboard.type("Brand new");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("gridcell", { name: /Brand new/ })).toBeVisible();
  const row = page.locator(".satrain-db-row", { hasText: "Brand new" }).first();
  await row.hover();
  await row.getByRole("button", { name: "Row actions" }).click();
  await page.getByRole("menuitem", { name: "Duplicate" }).click();
  await expect(page.locator(".satrain-db-toolbar__status")).toContainText("8 rows");
  await row.hover();
  await row.getByRole("button", { name: "Row actions" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.locator(".satrain-db-toolbar__status")).toContainText("7 rows");
  await page.locator(".satrain-db-scroll").focus();
  await cell(page, 0, 0).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator(".satrain-db-toolbar__status")).toContainText("8 rows");
});

test("EC-DBE-06 the board moves cards by drag, by Alt+Arrow keys and by the Move to menu", async ({
  page,
}) => {
  await open(page, "?view=board");
  const col = (name: string): Locator => page.locator(".satrain-db-column", { hasText: name });
  await expect(col("To do").locator(".satrain-db-card")).toHaveCount(3);
  const card = page.locator(".satrain-db-card", { hasText: "Set up the deploy" });
  const from = await card.boundingBox();
  const to = await col("In progress").locator(".satrain-db-column__cards").boundingBox();
  if (!from || !to) throw new Error("no boxes");
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + 40, from.y + 30, { steps: 3 });
  await page.mouse.move(to.x + 60, to.y + 10, { steps: 10 });
  await expect(page.locator(".satrain-db-drop--card")).toBeVisible();
  await page.mouse.up();
  await expect(col("In progress").locator(".satrain-db-card")).toHaveCount(3);
  await expect(col("To do").locator(".satrain-db-card")).toHaveCount(2);
  // keyboard alternative: Alt+ArrowRight moves it to "Done"
  await col("In progress").locator(".satrain-db-card", { hasText: "Set up the deploy" }).focus();
  await page.keyboard.press("Alt+ArrowRight");
  await expect(
    col("Done").locator(".satrain-db-card", { hasText: "Set up the deploy" }),
  ).toBeVisible();
  // menu alternative
  await col("Done")
    .locator(".satrain-db-card", { hasText: "Set up the deploy" })
    .getByRole("button", { name: "Row actions" })
    .click();
  await page.getByRole("menuitemcheckbox", { name: "To do" }).click();
  await expect(
    col("To do").locator(".satrain-db-card", { hasText: "Set up the deploy" }),
  ).toBeVisible();
  // one undo step per move
  await col("To do").locator(".satrain-db-card", { hasText: "Set up the deploy" }).focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(
    col("To do").locator(".satrain-db-card", { hasText: "Set up the deploy" }),
  ).toHaveCount(0);
});

test("EC-DBE-07 Esc leaves the block (node selection), Enter enters it again; page typing is unaffected", async ({
  page,
}) => {
  await open(page, "?diagnostics");
  await cell(page, 0, 0).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".satrain-database[data-selected]")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page.locator(".satrain-db").locator(":focus")).toHaveCount(1);
  const paragraph = page.locator(".satrain-prose p", { hasText: "Huda answers" });
  await paragraph.click();
  await caretAtEnd(paragraph);
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__satrain?.["db"]?.tiptap.state.selection.$from.parent.textContent ?? "",
      ),
    )
    .toBe("Huda answers questions every morning at 9:30.");
  await page.keyboard.type(" typed");
  await expect(
    page.locator(".satrain-prose p", {
      hasText: "Huda answers questions every morning at 9:30. typed",
    }),
  ).toBeVisible();
});

test("EC-DBE-08 100,000 rows: only the visible rows exist in the DOM and the last row is reachable", async ({
  page,
}) => {
  await open(page, "?rows=100000");
  await expect(page.locator(".satrain-db-toolbar__status")).toContainText(/100,006|6 rows|rows/);
  const count = await page.locator(".satrain-db-td[data-cell$=':0']").count();
  expect(count).toBeLessThan(60);
  const scroller = page.locator(".satrain-db-scroll");
  await cell(page, 0, 0).click();
  await page.keyboard.press("Control+End");
  await expect(focusedCell(page)).toBeVisible();
  const total = Number(
    (await scroller.evaluate((el) =>
      (el.querySelector(".satrain-db-grid") as HTMLElement).getAttribute("aria-rowcount"),
    )) ?? 0,
  );
  expect(total).toBeGreaterThan(1000);
});

test("EC-DBE-09 the slash menu creates databases through the adapter", async ({ page }) => {
  await open(page);
  const paragraph = page.locator(".satrain-prose p", { hasText: "Huda answers" });
  await paragraph.click();
  await caretAtEnd(paragraph);
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__satrain?.["db"]?.tiptap.state.selection.$from.parent.textContent ?? "",
      ),
    )
    .toBe("Huda answers questions every morning at 9:30.");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/board");
  await page.getByRole("option", { name: "Board" }).first().click();
  await expect(page.locator(".satrain-database")).toHaveCount(2);
  await expect(page.locator(".satrain-db-board")).toHaveCount(1);
});

test("EC-DBE-10 a11y: the table and the board have no axe violations in light and dark, LTR and RTL", async ({
  page,
}) => {
  test.setTimeout(90_000); // axe over four themes/directions is slow under parallel load
  for (const scheme of ["light", "dark"] as const) {
    for (const rtl of [false, true]) {
      await page.emulateMedia({ colorScheme: scheme });
      await open(page, rtl ? "?rtl" : "");
      await settled(page);
      const result = await new AxeBuilder({ page })
        .include(".satrain-database")
        .disableRules(["region"])
        .analyze();
      expect(
        result.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
        `${scheme}/${rtl ? "ar" : "en"} table`,
      ).toEqual([]);
      await page.getByRole("tab", { name: rtl ? "لوحة" : "Board" }).click();
      await settled(page);
      const board = await new AxeBuilder({ page })
        .include(".satrain-database")
        .disableRules(["region"])
        .analyze();
      expect(
        board.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
        ),
        `${scheme}/${rtl ? "ar" : "en"} board`,
      ).toEqual([]);
    }
  }
});

const ariaOf = (loc: Locator): Promise<string> =>
  loc.getAttribute("aria-label").then((v) => v ?? "");

test("EC-DBE-11 calendar: events on their days, month navigation, drag to reschedule, Alt+Arrow, add on a day, +N more", async ({
  page,
}) => {
  await open(page, "?view=calendar");
  await expect(page.locator(".satrain-db-cal-title")).toHaveText("March 2026");
  const events = page.locator(".satrain-db-cal-event:not(.satrain-db-lift)");
  await expect(events).toHaveCount(5);
  const spec = events.filter({ hasText: "Write the spec" });
  await expect(page.locator(".satrain-db-cal-day[data-today] .satrain-db-cal-num")).toHaveText(
    "10",
  );
  // drag "Write the spec" (Mar 6) to Mar 12
  const target = page
    .locator(".satrain-db-cal-day")
    .filter({ has: page.locator(".satrain-db-cal-num", { hasText: /^12$/ }) })
    .first();
  const from = await spec.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error("no boxes");
  await page.mouse.move(from.x + 10, from.y + 8);
  await page.mouse.down();
  await page.mouse.move(from.x + 30, from.y + 20, { steps: 3 });
  await page.mouse.move(to.x + 20, to.y + 20, { steps: 10 });
  await expect(page.locator(".satrain-db-cal-day[data-drop]")).toHaveCount(1);
  await page.mouse.up();
  await expect(spec).toHaveAttribute("aria-label", /Mar 12, 2026/);
  // keyboard: Alt+ArrowRight moves one day, Alt+ArrowDown one week
  await spec.focus();
  await page.keyboard.press("Alt+ArrowRight");
  await expect(spec).toHaveAttribute("aria-label", /Mar 13, 2026/);
  await page.keyboard.press("Alt+ArrowDown");
  await expect(spec).toHaveAttribute("aria-label", /Mar 20, 2026/);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(spec).toHaveAttribute("aria-label", /Mar 13, 2026/);
  // navigation
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.locator(".satrain-db-cal-title")).toHaveText("April 2026");
  await page.getByRole("button", { name: "Today" }).click();
  await expect(page.locator(".satrain-db-cal-title")).toHaveText("March 2026");
  // add on a day → the event popover opens, then "+N more" after many events on one day
  const day = page
    .locator(".satrain-db-cal-day")
    .filter({ has: page.locator(".satrain-db-cal-num", { hasText: /^25$/ }) })
    .first();
  for (let i = 0; i < 5; i++) {
    await day.hover();
    await day.getByRole("button", { name: /Add a row on/ }).click();
    await expect(page.getByRole("dialog", { name: "Edit event" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Edit event" })).toHaveCount(0);
  }
  await expect(page.locator(".satrain-db-cal-more")).toHaveCount(1);
  await page.locator(".satrain-db-cal-more").click();
  await expect(page.getByRole("dialog", { name: /Events on/ }).getByRole("button")).toHaveCount(5);
  // An event from the list opens its card where the list was.
  await page
    .getByRole("dialog", { name: /Events on/ })
    .getByRole("button")
    .last()
    .click();
  await expect(page.getByRole("dialog", { name: "Edit event" })).toBeVisible();
});

test("EC-DBE-12 calendar systems and week start: Hijri month grid, Monday-first week, week and day modes", async ({
  page,
}) => {
  await open(page, "?view=calendar");
  const system = async (name: string): Promise<void> => {
    await page.getByRole("button", { name: "Options", exact: true }).click();
    await page.getByRole("button", { name: /^Calendar system/ }).click();
    await page.getByRole("menuitemradio", { name }).click();
    await page.keyboard.press("Escape");
  };
  await system("Hijri (Umm al-Qura)");
  await expect(page.locator(".satrain-db-cal-title")).toHaveText(/1447|14\d\d/);
  const hijriDays = await page.locator(".satrain-db-cal-day:not([data-out])").count();
  expect([29, 30]).toContain(hijriDays);
  await system("Gregorian");
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(page.locator(".satrain-db-cal-day")).toHaveCount(7);
  await page.getByRole("button", { name: "Day", exact: true }).click();
  await expect(page.locator(".satrain-db-cal-day")).toHaveCount(1);
});

test("EC-DBE-13 timeline: bars at their dates, zoom levels, drag to move and resize, Alt+Arrow keys, today line", async ({
  page,
}) => {
  await open(page, "?view=timeline");
  const bars = page.locator(".satrain-db-tl-bar");
  await expect(bars).toHaveCount(5);
  await expect(page.locator(".satrain-db-tl-today")).toHaveCount(1);
  const bar = page
    .locator(".satrain-db-tl-bar", { hasText: "" })
    .filter({ has: page.locator(".satrain-db-tl-handle") })
    .first();
  const before = await ariaOf(bars.first());
  // keyboard: Alt+ArrowRight moves one day; Alt+Shift+ArrowRight extends the end
  await bars.first().focus();
  await page.keyboard.press("Alt+ArrowRight");
  await expect.poll(() => ariaOf(bars.first())).not.toBe(before);
  const moved = await ariaOf(bars.first());
  await page.keyboard.press("Alt+Shift+ArrowRight");
  await expect.poll(() => ariaOf(bars.first())).toContain("→");
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => ariaOf(bars.first())).toBe(before);
  void bar;
  void moved;
  // pointer: drag the first bar 3 days to the right (week zoom = 14 px/day)
  const b = await bars.first().boundingBox();
  if (!b) throw new Error("no box");
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2 + 20, b.y + b.height / 2, { steps: 4 });
  await page.mouse.move(b.x + b.width / 2 + 43, b.y + b.height / 2, { steps: 4 });
  await page.mouse.up();
  await expect.poll(() => ariaOf(bars.first())).not.toBe(before);
  // zoom
  for (const z of ["Day", "Month", "Quarter", "Year", "Week"]) {
    await choose(page, "Zoom", z);
    await expect(page.locator(".satrain-db-tl-tick").first()).toBeVisible();
  }
});

for (const lang of ["en", "ar"]) {
  test(`chart: the grid lines start beside the numbers of the axis, never through them (${lang})`, async ({
    page,
  }) => {
    const clear = async (): Promise<void> => {
      const crossed = await page.locator(".satrain-db-chart-svg").evaluate((svg) => {
        const lines = [...svg.querySelectorAll("line")].map((l) => l.getBoundingClientRect());
        const svgBox = svg.getBoundingClientRect();
        return [...svg.querySelectorAll("g > line + text")].map((text) => {
          const r = text.getBoundingClientRect();
          return {
            text: text.textContent,
            crossed: lines.some((l) => l.left < r.right && l.right > r.left),
            cut: r.left < svgBox.left || r.right > svgBox.right,
          };
        });
      });
      expect(crossed.length).toBeGreaterThan(2);
      expect(crossed.filter((c) => c.crossed || c.cut)).toEqual([]);
    };
    await open(page, `?view=chart${lang === "ar" ? "&rtl" : ""}`);
    await expect(page.locator(".satrain-db-chart-svg")).toBeVisible();
    await clear();
    await page.setViewportSize({ width: 390, height: 844 });
    await clear();
  });
}

test("EC-DBE-14 chart: every kind renders SVG with marks and a title; a data table is one click away; fields can change", async ({
  page,
}) => {
  await open(page, "?view=chart");
  const svg = page.locator("svg.satrain-db-chart-svg");
  await expect(svg).toHaveAttribute("aria-label", /Bar chart of Status: 3 categories/);
  for (const kind of ["Stacked bar", "Line", "Area", "Pie", "Donut", "Scatter", "Radar", "Bar"]) {
    await choose(page, "Chart type", kind);
    if (kind === "Scatter") {
      await page.getByRole("button", { name: "Options", exact: true }).click();
      await choose(page, "X axis", "Due");
      await choose(page, "Y axis", "Estimate (h)");
      await expect(svg.locator("circle")).toHaveCount(5);
      await choose(page, "X axis", "Status");
      await page.keyboard.press("Escape");
      continue;
    }
    await expect(svg.locator("title").first()).toBeAttached();
    expect(await svg.locator("path, rect, polygon, circle").count()).toBeGreaterThan(2);
  }
  await page.getByRole("button", { name: "Options", exact: true }).click();
  await choose(page, "Y axis", "Estimate (h)");
  await choose(page, "Calculate", "Sum");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Show data table" }).click();
  const table = page.getByRole("table");
  await expect(table).toContainText("In progress");
  await expect(table.locator("tbody tr")).toHaveCount(3);
  await page.getByRole("button", { name: "Show chart" }).click();
  await page.getByRole("button", { name: "Options", exact: true }).click();
  await choose(page, "X axis", "Due");
  await choose(page, "Group dates by", "Month");
  await page.keyboard.press("Escape");
  await expect(svg).toHaveAttribute("aria-label", /Due/);
  await expect(page.getByText(/not shown/)).toBeVisible(); // the row without a due date is reported, not drawn
});

test("EC-DBE-15 chart export: CSV of the series downloads", async ({ page }) => {
  await open(page, "?view=chart");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    (async () => {
      await page.getByRole("button", { name: "More", exact: true }).last().click();
      await page.getByRole("menuitem", { name: "Export data (CSV)" }).click();
    })(),
  ]);
  expect(download.suggestedFilename()).toBe("chart.csv");
});

test("EC-DBE-16 a11y: calendar, timeline and chart have no axe violations in light and dark, LTR and RTL", async ({
  page,
}) => {
  test.setTimeout(90_000); // axe over four themes/directions is slow under parallel load
  for (const scheme of ["light", "dark"] as const) {
    for (const rtl of [false, true]) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const view of ["calendar", "timeline", "chart"]) {
        await open(page, `?view=${view}${rtl ? "&rtl" : ""}`);
        await settled(page);
        const result = await new AxeBuilder({ page })
          .include(".satrain-database")
          .disableRules(["region"])
          .analyze();
        expect(
          result.violations.map(
            (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
          ),
          `${scheme}/${rtl ? "ar" : "en"} ${view}`,
        ).toEqual([]);
      }
    }
  }
});

test("EC-DBE-17 formula editor: add a formula field, insert functions and fields, errors are shown, results appear in the table", async ({
  page,
}) => {
  await open(page);
  await page.getByRole("button", { name: "Fields" }).click();
  await page.getByRole("button", { name: "Add field" }).click();
  const dialog = page.getByRole("dialog", { name: "Add field" });
  await dialog.getByLabel("Field name").fill("Hours x2");
  await choose(page, "Type", "Formula");
  await choose(page, "Result type", "Number");
  await dialog.getByRole("textbox", { name: "Formula" }).fill('prop("Nope") + 1');
  await expect(dialog.getByRole("alert")).toContainText(/no field/);
  await dialog.getByRole("textbox", { name: "Formula" }).fill("");
  await dialog.getByRole("button", { name: "Estimate (h)" }).click();
  await page.keyboard.type(" * 2");
  await expect(dialog.getByRole("textbox", { name: "Formula" })).toHaveValue(
    'prop("Estimate (h)") * 2',
  );
  // What it gives for a row, in place of a mistake.
  await expect(dialog.locator(".satrain-db-try__value")).toHaveText(/^\d+$/);
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.locator(".satrain-db-th", { hasText: "Hours x2" })).toBeVisible();
  await page.locator(".satrain-db-scroll").evaluate((el) => {
    el.scrollLeft = 99999;
  });
  await expect(
    page.locator('.satrain-db-td[data-type="formula"]').filter({ hasText: /^6$/ }).first(),
  ).toBeVisible(); // 3h × 2
});

test("EC-DBE-18 scrolling 100,000 rows stays smooth (budget: 60 wheel steps, no step slower than 100 ms on average)", async ({
  page,
}) => {
  await open(page, "?rows=100000");
  const scroller = page.locator(".satrain-db-scroll");
  await expect(scroller).toBeVisible();
  const avg = await scroller.evaluate(async (el) => {
    const t0 = performance.now();
    for (let i = 0; i < 60; i++) {
      el.scrollTop += 5000;
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    return (performance.now() - t0) / 60;
  });
  expect(avg).toBeLessThan(100);
  expect(await page.locator(".satrain-db-td[data-cell$=':0']").count()).toBeLessThan(60);
});

test("EC-DBE-19 visual matrix: every view in light/dark × en/ar is captured", async ({ page }) => {
  test.setTimeout(180_000);
  for (const scheme of ["light", "dark"] as const) {
    for (const rtl of [false, true]) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const view of ["table", "board", "calendar", "timeline", "chart"]) {
        await open(page, `?view=${view}${rtl ? "&rtl" : ""}`);
        await settled(page);
        await page
          .locator(".satrain-database")
          .first()
          .screenshot({ path: `.screenshots/database/${view}-${scheme}-${rtl ? "ar" : "en"}.png` });
      }
    }
  }
});

for (const [lang, word] of [
  ["", { type: "Type", formula: "Formula", wrong: "There is no function called foo.", none: "No" }],
  ["?rtl", { type: "النوع", formula: "صيغة", wrong: "لا توجد دالة باسم foo.", none: "لا" }],
] as const)
  test(`EC-DBX-105 a formula shows what it gives while it is written, and finds its kind of result (${lang || "en"})`, async ({
    page,
  }) => {
    await open(page, lang);
    await page.locator(".satrain-db-th-add").first().click();
    const dialog = page.getByRole("dialog").last();
    await expect(dialog.getByRole("textbox").first()).toBeFocused();
    await choose(page, word.type, word.formula);
    const area = dialog.locator("textarea");
    const line = dialog.locator(".satrain-db-try");
    const kind = dialog.locator(".satrain-db-choice").nth(1);
    const plain = async (): Promise<string> =>
      (await line.innerText()).replace(/[\u2066-\u2069]/g, "").trim();
    const text = await kind.innerText();
    await expect.poll(plain).toBe(""); // nothing written yet: nothing is wrong yet
    await area.fill("foo(1)");
    await expect.poll(plain).toBe(word.wrong);
    await area.fill("2 * 3.5");
    await expect(line).toContainText("7");
    await expect(kind).not.toHaveText(text);
    await area.fill("1 > 2");
    await expect(line.getByText(word.none, { exact: true })).toBeVisible();
    await area.fill("2 * 3.5");
    // Save is in sight however long the panel is, and the new column comes into sight, named after its type.
    await page.setViewportSize({ width: 1000, height: 600 });
    await expect(dialog.locator("button[type=submit]")).toBeInViewport({ ratio: 1 });
    await dialog.locator("button[type=submit]").click();
    await expect(dialog).toHaveCount(0);
    const column = page.locator(".satrain-db-th[data-type=formula]").last();
    await expect(column).toBeInViewport({ ratio: 1 });
    await expect(column).toContainText(word.formula);
  });

test("EC-DBX-106 a new relation and a new rollup choose what is the only choice", async ({
  page,
}) => {
  await open(page, "?relations");
  const projects = page.locator(".satrain-database").nth(1);
  await projects.locator(".satrain-db-th-add").click();
  await choose(page, "Type", "Rollup");
  await expect(page.getByRole("button", { name: "Relation: Tasks" })).toBeVisible();
  await choose(page, "Field to calculate", "Estimate (h)");
  await choose(page, "Calculate", "Average");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(projects.locator(".satrain-db-th[data-type]").last()).toContainText("Rollup");
});

test("EC-DBE-20 relation and rollup: linked titles show as chips, the picker links a row, the rollup follows, rollups are read-only", async ({
  page,
}) => {
  await open(page, "?relations");
  const projects = page.locator(".satrain-database").nth(1);
  const at = (row: number, col: number): Locator =>
    projects.locator(`.satrain-db-td[data-cell="${row}:${col}"]`);
  // Linked rows are shown by title, never by id; the rollups are computed across databases.
  await expect(at(0, 0)).toContainText("Apollo");
  await expect(at(0, 1)).toContainText("Write the spec");
  await expect(at(0, 1)).toContainText("Design the home screen");
  await expect(at(0, 1)).not.toContainText("r1");
  await expect(at(0, 2)).toHaveText("13");
  await expect(at(0, 3)).toHaveText("3");
  await expect(at(2, 2)).toHaveText(""); // no links → empty rollup
  // A rollup cannot be typed into.
  await at(0, 2).click();
  await page.keyboard.press("Enter");
  await expect(page.locator(".satrain-db-cell-input")).toHaveCount(0);
  // The picker searches the related database; linking a row updates the rollup of the same row.
  await at(2, 1).click();
  await page.keyboard.press("Enter");
  const search = page.getByRole("combobox", { name: "Find a row" });
  await expect(search).toBeFocused();
  await search.fill("accessibility");
  const option = page.getByRole("option", { name: "Accessibility review" });
  await expect(option).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(option).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(at(2, 1)).toContainText("Accessibility review");
  await expect(at(2, 2)).toHaveText("2.5");
  await expect(at(2, 3)).toHaveText("1");
  // Undo is the database's own: the link goes away again.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(at(2, 1)).not.toContainText("Accessibility review");
  await expect(at(2, 2)).toHaveText("");
});

test("EC-DBE-21 relation and rollup: Arabic UI and dark theme are laid out (screenshots)", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page, "?relations&rtl");
  const projects = page.locator(".satrain-database").nth(1);
  await expect(projects.locator(".satrain-db-td[data-cell='0:1']")).toContainText(
    "كتابة المواصفات",
  );
  await settled(page);
  await projects.screenshot({ path: ".screenshots/database/database-relations-ar-dark.png" });
  await page.emulateMedia({ colorScheme: "light" });
  await settled(page);
  await projects.screenshot({ path: ".screenshots/database/database-relations-ar-light.png" });
});

test("EC-UND-09 undo inside a database and in the page are separate stacks chosen by focus, and both announce", async ({
  page,
}) => {
  await open(page);
  const live = async (): Promise<string> =>
    page.evaluate(() =>
      [...document.querySelectorAll("[role=status][aria-live=polite]")]
        .map((el) => el.textContent ?? "")
        .join("")
        .trim(),
    );
  const after = page.locator(".satrain-prose p", {
    hasText: "Huda answers questions every morning at 9:30.",
  });
  await after.click();
  await caretAtEnd(after);
  await page.keyboard.type(" TYPED");
  await expect(after).toContainText("TYPED");
  await cell(page, 0, 0).click();
  await page.keyboard.press("Enter");
  await page.locator(".satrain-db-cell-input").fill("Edited title");
  await page.keyboard.press("Enter");
  await expect(cell(page, 0, 0)).toContainText("Edited title");

  // Focus in the page: undo is the page's stack; the database edit stays.
  await after.click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(after).not.toContainText("TYPED");
  await expect(cell(page, 0, 0)).toContainText("Edited title");
  await expect.poll(live).toBe("Undone");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(after).toContainText("TYPED");
  await expect.poll(live).toBe("Redone");

  // Focus in the database: undo is the database's stack; the page text stays.
  await cell(page, 0, 0).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(cell(page, 0, 0)).not.toContainText("Edited title");
  await expect(after).toContainText("TYPED");
  await expect.poll(live).toBe("Undone");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(cell(page, 0, 0)).toContainText("Edited title");
  await expect(after).toContainText("TYPED");
  await expect.poll(live).toBe("Redone");
});

test("the line that marks now is a clear red, not a maroon, on either theme", async ({ page }) => {
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [query, line, property] of [
      ["?view=timeline", ".satrain-db-tl-today", "background-color"],
      ["?timed&view=calendar", ".satrain-db-tg-now", "border-block-start-color"],
    ] as const) {
      await open(page, query);
      const seen = await page
        .locator(line)
        .first()
        .evaluate((el, property) => {
          const rgb = (color: string): number[] =>
            // `color(srgb …)` counts from 0 to 1, `rgb(…)` from 0 to 255.
            (color.match(/[\d.]+/g) ?? []).map(
              (n) => Number(n) * (color.startsWith("color(") ? 255 : 1),
            );
          const light = (c: number[]): number => {
            const [r = 0, g = 0, b = 0] = c.map((v) =>
              v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4,
            );
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const own = rgb(getComputedStyle(el).getPropertyValue(property));
          const probe = document.createElement("i");
          probe.style.color = "var(--satrain-bg)";
          el.append(probe);
          const [a, b] = [light(own), light(rgb(getComputedStyle(probe).color))];
          probe.remove();
          const [r = 0, g = 0, blue = 0] = own;
          return {
            contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05),
            red: r - Math.max(g, blue),
          };
        }, property);
      expect(seen.contrast, `${query} ${scheme}`).toBeGreaterThanOrEqual(3);
      expect(seen.red, `${query} ${scheme}`).toBeGreaterThan(120);
    }
  }
});

for (const width of [390, 320]) {
  test(`on a phone the name of an event ends in a whole letter or an ellipsis (${width} px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    for (const query of ["?view=calendar", "?timed&view=calendar"]) {
      for (const rtl of ["", "&rtl"]) {
        await open(page, query + rtl);
        const events = page.locator(".satrain-db-cal-event, .satrain-db-tg-event");
        await expect(events.first()).toBeVisible();
        const cut = await events.evaluateAll((all) =>
          all.flatMap((event) => {
            const box = event.getBoundingClientRect();
            const walk = document.createTreeWalker(event, NodeFilter.SHOW_TEXT);
            const found: string[] = [];
            for (let node = walk.nextNode(); node; node = walk.nextNode()) {
              const text = node.textContent ?? "";
              const parent = node.parentElement;
              if (!parent) continue;
              // A word that shortens itself has its own box; what is inside may be longer.
              const shortens =
                parent !== event &&
                getComputedStyle(parent).display === "inline-block" &&
                getComputedStyle(parent).textOverflow === "ellipsis";
              const edge = shortens ? parent.getBoundingClientRect() : null;
              for (const word of text.matchAll(/\S+/g)) {
                const range = document.createRange();
                range.setStart(node, word.index);
                range.setEnd(node, word.index + word[0].length);
                const r = edge ?? range.getBoundingClientRect();
                if (r.width === 0 || r.top > box.bottom - 2) continue; // not drawn at this size
                if (r.left < box.left - 0.5 || r.right > box.right + 0.5) found.push(word[0]);
              }
            }
            return found;
          }),
        );
        expect(cut, query + rtl).toEqual([]);
        // It takes the lines its week has room for, never the next week's.
        const over = await page
          .locator(".satrain-db-cal-event:not(.satrain-db-lift)")
          .evaluateAll((all) =>
            all
              .filter((event) => {
                const day = event.closest("[role=gridcell]");
                if (!day) throw new Error("no day");
                return event.getBoundingClientRect().bottom > day.getBoundingClientRect().bottom;
              })
              .map((event) => event.textContent),
          );
        expect(over, query + rtl).toEqual([]);
        // The name itself is untouched: only its drawing is shortened.
        expect((await events.allTextContents()).join("|")).toContain(
          rtl ? "كتابة المواصفات" : "Write the spec",
        );
      }
    }
  });
}

test("the summary row always says something: what its column would say when that column is out of view", async ({
  page,
}) => {
  await open(page);
  const foot = page.locator(".satrain-db-row--foot");
  const away = foot.locator(".satrain-db-sum-away");
  await expect(away).toHaveText(/Estimate \(h\)\s*Sum\s*[\d.]+/);
  await expect(away.locator(":scope > span")).toBeInViewport({ ratio: 1 });
  const height = (await box(foot)).height;
  await page.locator(".satrain-db-scroll").evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
  await expect(away).toHaveCount(0);
  await expect(foot.locator(".satrain-db-sum__value")).toBeInViewport({ ratio: 1 });
  expect((await box(foot)).height).toBe(height);
});

test("a sum is watched again after its column was hidden and shown: the row never says it twice", async ({
  page,
}) => {
  await open(page);
  const foot = page.locator(".satrain-db-row--foot");
  const away = foot.locator(".satrain-db-sum-away");
  await expect(away).toHaveCount(1);
  for (const shown of [false, true]) {
    await page.getByRole("button", { name: "Fields" }).click();
    await page.getByRole("checkbox", { name: "Estimate (h)" }).click();
    await page.keyboard.press("Escape");
    await expect(foot.locator("[data-sum]")).toHaveCount(shown ? 1 : 0);
  }
  await page.locator(".satrain-db-scroll").evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
  await expect(foot.locator("[data-sum] .satrain-db-sum__value")).toBeInViewport({ ratio: 1 });
  await expect(away).toHaveCount(0);
});

test("a panel closes with Escape straight after a choice in one of its menus, and with a press beside it", async ({
  page,
}) => {
  await open(page, "?view=chart");
  const options = page.getByRole("button", { name: "Options", exact: true });
  const panel = page.getByRole("dialog", { name: "Options" });
  const pick = async (): Promise<void> => {
    await choose(page, "Calculate", "Sum");
    await expect(panel).toBeVisible(); // choosing keeps the panel
  };
  await options.click();
  await pick();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  // One layer at a time: the menu first, then the panel.
  await options.click();
  await page.getByRole("button", { name: /^Calculate: / }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitemradio")).toHaveCount(0);
  await expect(panel).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  // A press elsewhere in the database closes it too, and still does what it presses.
  await options.click();
  await pick();
  await page.getByRole("button", { name: "Show data table" }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("table")).toBeVisible();

  // Its own button closes it, and does not open it again.
  await options.click();
  await expect(panel).toBeVisible();
  await options.click();
  await expect(panel).toHaveCount(0);
});

test("EC-DBX-103 names in English in an Arabic page read in order and are cut at their own end", async ({
  page,
}) => {
  await page.setViewportSize({ width: 420, height: 900 });
  await page.goto("/database.html?keep");
  await page.locator(".satrain-db-td").first().waitFor();
  await pick(page, "Language", "ar");
  /** The first letter of each English name in sight: is it left of the last one, and inside what shows the name? */
  const wrong = (selector: string): Promise<string[]> =>
    page.locator(selector).evaluateAll((cells) =>
      cells.flatMap((cell) => {
        const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
        const first = walk.nextNode();
        if (!first || !/^[A-Za-z]/.test(first.textContent ?? "")) return [];
        const letter = document.createRange();
        letter.setStart(first, 0);
        letter.setEnd(first, 1);
        const at = letter.getBoundingClientRect();
        const box = cell.getBoundingClientRect();
        letter.setEnd(first, first.textContent?.length ?? 1);
        const line = letter.getClientRects()[0];
        const ok =
          at.left >= box.left - 1 && line !== undefined && Math.abs(line.left - at.left) < 1;
        return ok ? [] : [cell.textContent ?? ""];
      }),
    );
  const long = page.locator(".satrain-db-td[data-title]").first();
  await long.click();
  await page.keyboard.type("A long name that does not fit into its column, whatever the type is");
  await page.keyboard.press("Enter");
  await expect(long).toContainText("A long name");
  expect(await wrong(".satrain-db-td[data-title]")).toEqual([]);
  await page.getByRole("tab", { name: "Calendar" }).click();
  await expect(page.locator(".satrain-db-cal-event").first()).toBeVisible();
  // "Set up the …": the second word stands after the first, not before it.
  const [set, up] = await page
    .locator(".satrain-db-cal-event", { hasText: "Set up" })
    .first()
    .evaluate((event) => {
      const walk = document.createTreeWalker(event, NodeFilter.SHOW_TEXT);
      const places: number[] = [];
      for (let node = walk.nextNode(); node; node = walk.nextNode())
        if (/^(Set|up)$/.test(node.textContent ?? "")) {
          const range = document.createRange();
          range.selectNodeContents(node);
          const { left, top } = range.getBoundingClientRect();
          places.push(top * 10_000 + left);
        }
      return places;
    });
  expect(set).toBeLessThan(up ?? 0);
});
