import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { box, settled } from "./helpers.ts";

const headers = (page: Page): Promise<string[]> =>
  page.locator(".satrain-db-th .satrain-db-th__name").allInnerTexts();
const label = (page: Page, name: string): Locator =>
  page.locator(".satrain-db-th__label", { hasText: name }).first();
const rowCount = (page: Page): Promise<number> =>
  page.locator('.satrain-db-body .satrain-db-td[data-cell$=":0"]').count();

/** Real touches are sent over the Chrome DevTools protocol, which no other engine has. */
const CDP_ONLY = "Synthetic touch is Chromium-only (CDP)";

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1000 });
});

async function open(page: Page, query = ""): Promise<void> {
  await page.goto(`/database.html${query}`);
  await expect(page.locator(".satrain-database .satrain-db-tabs").first()).toBeVisible();
}

/** Press on the center of `from`, move in steps to the center of `to`, release. */
async function drag(page: Page, from: Locator, to: Locator, dy = 0): Promise<void> {
  const a = await box(from);
  const b = await box(to);
  await page.mouse.move(a.left + a.width / 2, a.top + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.left + b.width / 2, b.top + b.height / 2 + dy, { steps: 8 });
  await page.mouse.up();
}

test("EC-DBX-32 dragging a column header reorders the fields of the view; a click still sorts", async ({
  page,
}) => {
  await open(page);
  const before = await headers(page);
  expect(before.length).toBeGreaterThan(2);
  const [first, second] = [before[0] ?? "", before[1] ?? ""];
  await drag(page, label(page, first), label(page, second), 0);
  await expect.poll(() => headers(page)).toEqual([second, first, ...before.slice(2)]);
  // A plain click sorts (and is not swallowed by the previous drag).
  await label(page, first).click();
  await expect(page.locator(".satrain-db-th", { hasText: first }).first()).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
});

/** Runs in the page: notes at the next press whether its first real move takes the column, and the frames until it is seen. */
function framesUntilHeld(): void {
  const pressed = (down: PointerEvent): void => {
    // After the listeners of the table, so that its work for a frame is done when this one counts it.
    const move = (e: PointerEvent): void => {
      if (Math.abs(e.clientX - down.clientX) <= 5) return;
      window.removeEventListener("pointermove", move);
      const seen = {
        taken: document.querySelector<HTMLElement>("[data-carrying]") !== null,
        frames: 0,
      };
      const frame = (): void => {
        seen.frames++;
        if (!document.querySelector<HTMLElement>('[data-carry="held"]'))
          requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
      Reflect.set(window, "held", seen);
    };
    window.addEventListener("pointermove", move);
  };
  window.addEventListener("pointerdown", pressed, { once: true });
}

test("EC-DBX-32 EC-DBX-99 Alt+Shift+Arrow and the column menu move a column; a drag carries it whole; Esc cancels", async ({
  page,
}) => {
  await open(page);
  const before = await headers(page);
  const name = before[0] ?? "";
  await label(page, name).focus();
  await page.keyboard.press("Alt+Shift+ArrowRight");
  await expect.poll(() => headers(page)).toEqual([before[1] ?? "", name, ...before.slice(2)]);
  await expect(
    page.locator('[role="status"]').filter({ hasText: /moved to position 2/ }),
  ).toHaveCount(1);
  // Menu entry
  await page
    .locator(".satrain-db-th", { hasText: name })
    .getByRole("button", { name: "Column menu" })
    .click();
  await page.getByRole("menuitem", { name: "Move column before" }).click();
  await expect.poll(() => headers(page)).toEqual(before);
  // Esc cancels
  const a = await box(label(page, name));
  await page.mouse.move(a.left + 8, a.top + 8);
  await page.evaluate(framesUntilHeld);
  await page.mouse.down();
  await page.mouse.move(a.left + 260, a.top + 8, { steps: 6 });
  // The whole column is under the pointer and the ones it passed have made room.
  const held = page.locator('[data-carry="held"]');
  await expect(held).toHaveCount((await rowCount(page)) + 1);
  // Taken in the event of the move itself, also right after the menu closed, and carried in the first frame after it.
  expect(await page.evaluate(() => Reflect.get(window, "held"))).toEqual({
    taken: true,
    frames: 1,
  });
  await expect(page.locator('.satrain-db-th[data-carry="back"]')).not.toHaveCount(0);
  await expect.poll(async () => (await box(label(page, name))).left).toBeCloseTo(a.left + 252, 0);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator("[data-carry], [data-carrying], [data-settling]")).toHaveCount(0);
  await expect.poll(async () => (await box(label(page, name))).left).toBeCloseTo(a.left, 0);
  expect(await headers(page)).toEqual(before);
});

test("EC-DBX-33 the + bar adds a row on click, several on drag, and drag back removes only empty ones (one undo step)", async ({
  page,
}) => {
  await open(page);
  const n = await rowCount(page);
  const bar = page.locator(".satrain-db-addrow").first();
  await bar.click();
  await expect.poll(() => rowCount(page)).toBe(n + 1);
  await page.keyboard.press("Escape"); // the new row opens in edit mode; leave it so Ctrl+Z reaches the grid
  // Drag down by ~3 rows.
  const b = await box(bar);
  await page.mouse.move(b.left + 40, b.top + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.left + 40, b.top + b.height / 2 + 36 * 3, { steps: 8 });
  await expect(page.locator(".satrain-db-ghost")).toBeVisible();
  await page.mouse.up();
  await expect.poll(() => rowCount(page)).toBe(n + 4);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => rowCount(page)).toBe(n + 1); // one drag = one undo step
  // Drag back up: only the empty row goes; real rows are untouched.
  const again = await box(page.locator(".satrain-db-addrow").first());
  await page.mouse.move(again.left + 40, again.top + again.height / 2);
  await page.mouse.down();
  await page.mouse.move(again.left + 40, again.top - 36 * 6, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => rowCount(page)).toBe(n);
});

test("EC-DBX-118 rows added by a drag can be undone at once, also when nothing had the focus", async ({
  page,
}) => {
  await open(page);
  const n = await rowCount(page);
  const b = await box(page.locator(".satrain-db-addrow").first());
  await page.mouse.move(b.left + 40, b.top + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.left + 40, b.top + b.height / 2 + 36 * 3, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => rowCount(page)).toBe(n + 3);
  await expect(page.locator(".satrain-db-td:focus")).toHaveCount(1);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => rowCount(page)).toBe(n);
});

test("EC-DBX-34 the + after the last column asks for a new field on a press and adds several on drag", async ({
  page,
}) => {
  await page.setViewportSize({ width: 2400, height: 1000 }); // room to drag outward
  await open(page);
  const before = (await headers(page)).length;
  const add = page.getByRole("dialog", { name: "Add field" });
  await page.locator(".satrain-db-th-add").first().click();
  await add.getByRole("button", { name: "Cancel" }).click();
  await expect(add).toHaveCount(0);
  expect((await headers(page)).length).toBe(before);
  await page.locator(".satrain-db-th-add").first().click();
  await page.keyboard.type("Notes");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await headers(page)).length).toBe(before + 1);
  await expect(page.locator(".satrain-db-th[data-type]").last()).toContainText("Notes");
  // A right click on a header opens its menu.
  await page.locator(".satrain-db-th[data-type]").last().click({ button: "right" });
  await expect(page.getByRole("menuitem", { name: "Edit field" })).toBeVisible();
  await page.keyboard.press("Escape");
  const handle = page.locator(".satrain-db-th-add").first();
  await handle.scrollIntoViewIfNeeded();
  const b = await box(handle);
  await page.mouse.move(b.left + 8, b.top + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.left + 8 + 180 * 2, b.top + b.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await headers(page)).length).toBe(before + 3);
});

test("EC-DBX-129 the dialog of a field: one height for its controls, a choice not made is quiet, a formula grows with its words", async ({
  page,
}) => {
  await open(page);
  await page.locator(".satrain-db-th-add").first().click();
  const add = page.getByRole("dialog", { name: "Add field" });
  const height = async (at: Locator): Promise<number> => (await box(at)).height;
  const name = add.locator("input.satrain-db-input").first();
  const type = add.getByRole("button", { name: /^Type/ });
  expect(await height(name)).toBeCloseTo(await height(type), 0);
  await type.click();
  await page.getByRole("menuitemradio", { name: "Relation" }).click();
  const color = (at: Locator): Promise<string> => at.evaluate((e) => getComputedStyle(e).color);
  const unset = add.locator(".satrain-db-choice__value[data-empty]").first();
  expect(await color(unset)).not.toBe(await color(type.locator(".satrain-db-choice__value")));
  await type.click();
  await page.getByRole("menuitemradio", { name: "Formula" }).click();
  const formula = add.locator(".satrain-db-formula");
  const before = await height(formula);
  await formula.fill(Array.from({ length: 9 }, (_, i) => `${i} +`).join("\n"));
  const grown = await height(formula);
  await formula.fill(Array.from({ length: 60 }, (_, i) => `${i} +`).join("\n"));
  const most = await height(formula);
  await expect(formula).toHaveCSS("resize", "none");
  // Firefox has no `field-sizing` yet: there it scrolls from the start.
  if (await page.evaluate(() => CSS.supports("field-sizing", "content"))) {
    expect(grown).toBeGreaterThan(before + 20);
    expect(most).toBeGreaterThan(grown);
  }
  expect(most).toBeLessThan(400);
});

test("EC-DBX-35 capabilities turn the direct-manipulation features off per editor (?caps=off)", async ({
  page,
}) => {
  await open(page, "?caps=off");
  await expect(page.locator(".satrain-db-th-add")).toHaveCount(0);
  await expect(page.locator(".satrain-db-addrow")).toHaveCount(0);
  await expect(page.locator(".satrain-db-th__label[data-reorder]")).toHaveCount(0);
});

const columnNames = (page: Page): Promise<string[]> =>
  page
    .locator(".satrain-db-column")
    .evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")?.split(",")[0] ?? ""));

test("EC-DBX-37 board columns reorder by dragging the grip and by Alt+Arrow; Esc cancels", async ({
  page,
}) => {
  await open(page, "?view=board");
  const before = await columnNames(page);
  expect(before.length).toBeGreaterThan(2);
  const grip = (i: number): Locator => page.locator(".satrain-db-column__grip").nth(i);
  const column = (i: number): Locator => page.locator(".satrain-db-column").nth(i);
  await column(0).hover();
  // Drag the first column past the second one.
  const a = await box(grip(0));
  const b = await box(column(1));
  await page.mouse.move(a.left + a.width / 2, a.top + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.left + b.width * 0.8, b.top + 30, { steps: 8 });
  await expect(page.locator(".satrain-db-column[data-column-drop]")).toHaveCount(1);
  await page.mouse.up();
  await expect
    .poll(() => columnNames(page))
    .toEqual([before[1] ?? "", before[0] ?? "", ...before.slice(2)]);
  // Keyboard: Alt+ArrowLeft on the moved column's grip puts it back.
  await grip(1).focus();
  await page.keyboard.press("Alt+ArrowLeft");
  await expect.poll(() => columnNames(page)).toEqual(before);
  // Esc cancels a drag and does not leave the block.
  const c = await box(grip(0));
  await page.mouse.move(c.left + c.width / 2, c.top + c.height / 2);
  await page.mouse.down();
  await page.mouse.move(c.left + 300, c.top + 20, { steps: 6 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect.poll(() => columnNames(page)).toEqual(before); // the copy has flown home
  await expect(page.locator(".satrain-db-column").first()).toBeVisible();
});

test("EC-DBX-38 the board adds a column (a select option) and capabilities hide it", async ({
  page,
}) => {
  await open(page, "?view=board");
  const n = (await columnNames(page)).length;
  await page.getByRole("button", { name: "Add column" }).click();
  await expect.poll(async () => (await columnNames(page)).length).toBe(n + 1);
  await expect(page.locator(".satrain-db-column", { hasText: "New column" })).toHaveCount(1);
  await open(page, "?view=board&caps=off");
  await expect(page.getByRole("button", { name: "Add column" })).toHaveCount(0);
  await expect(page.locator(".satrain-db-column__grip")).toHaveCount(0);
});

test("EC-DBX-39 list and gallery: drag a row/card to reorder (one undo step), the + bar adds rows", async ({
  page,
}) => {
  await open(page, "?view=list");
  const titles = (): Promise<string[]> => page.locator(".satrain-db-list__title").allInnerTexts();
  const before = await titles();
  expect(before.length).toBeGreaterThan(3);
  const items = page.locator(".satrain-db-list__row:not(.satrain-db-lift)");
  await drag(page, items.nth(0), items.nth(2), 4);
  await expect
    .poll(titles)
    .toEqual([before[1] ?? "", before[2] ?? "", before[0] ?? "", ...before.slice(3)]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(titles).toEqual(before);
  await page.locator(".satrain-db-addrow").click();
  await expect(page.locator(".satrain-db-list__row:not(.satrain-db-lift)")).toHaveCount(
    before.length + 1,
  ); // the new row opens in edit mode

  await open(page, "?view=gallery");
  const cards = page.locator(".satrain-db-card:not(.satrain-db-lift)");
  const names = (): Promise<string[]> => page.locator(".satrain-db-card__title").allInnerTexts();
  const g = await names();
  expect(g.length).toBeGreaterThan(2);
  const a = await box(cards.nth(0));
  const c = await box(cards.nth(2));
  await page.mouse.move(a.left + 20, a.top + 20);
  await page.mouse.down();
  await page.mouse.move(c.left + c.width * 0.8, c.top + 30, { steps: 8 });
  // The card is under the pointer, its place is open where it would land, and the others have moved up.
  await expect(page.locator(".satrain-db-lift")).toBeVisible();
  await expect
    .poll(async () => (await box(page.locator("[data-lifted]"))).left)
    .toBeCloseTo(c.left, 0);
  await page.mouse.up();
  await expect.poll(names).toEqual([g[1] ?? "", g[2] ?? "", g[0] ?? "", ...g.slice(3)]);
});

test("EC-DBX-135 gallery: the lifted card keeps its look, its neighbors glide, and it lands without a jump", async ({
  page,
}) => {
  await open(page, "?view=gallery");
  const cards = page.locator(".satrain-db-card:not(.satrain-db-lift)");
  const a = await box(cards.nth(0));
  const b = await box(cards.nth(1));
  await page.mouse.move(a.left + 20, a.top + 20);
  await page.mouse.down();
  await page.mouse.move(a.left + 40, a.top + 24, { steps: 3 });
  const lift = page.locator(".satrain-db-lift");
  await expect(lift).toBeVisible();
  // The properties stand under each other in the air as they do on the ground.
  const flow = (el: Element): string =>
    getComputedStyle(el.querySelector(".satrain-db-card__props") ?? el).flexDirection;
  expect(await lift.evaluate(flow)).toBe(await cards.nth(1).evaluate(flow));
  // Every place the neighbor is seen at while it makes room.
  const seen = page.evaluate(
    () =>
      new Promise<number[]>((done) => {
        const el = document.body.querySelectorAll(".satrain-db-card:not(.satrain-db-lift)")[1];
        const at: number[] = [];
        const until = performance.now() + 1200;
        const look = (): void => {
          at.push(el?.getBoundingClientRect().left ?? 0);
          if (performance.now() < until) requestAnimationFrame(look);
          else done(at);
        };
        look();
      }),
  );
  await page.mouse.move(b.left + b.width / 2, b.top + 30, { steps: 6 });
  const way = [...new Set(await seen)];
  expect(way[0]).toBeCloseTo(b.left, 0);
  expect(way.at(-1)).toBeCloseTo(a.left, 0);
  expect(way.filter((x) => x > a.left + 1 && x < b.left - 1).length).toBeGreaterThan(2);
  await page.mouse.up();
  await expect(lift).toHaveCount(0);
  await expect(page.locator("[data-landing]")).toHaveCount(0);
});

for (const dir of ["", "&rtl"])
  test(`EC-DBX-136 board: the grip of a column lies on nothing and inside its column (${dir || "ltr"})`, async ({
    page,
  }) => {
    await open(page, `?view=board${dir}`);
    const column = page.locator(".satrain-db-column").first();
    await column.hover();
    const grip = await box(column.locator(".satrain-db-column__grip"));
    const [whole, name] = [
      await box(column),
      await box(column.locator(".satrain-db-column__toggle")),
    ];
    expect(grip.left).toBeGreaterThanOrEqual(whole.left);
    expect(grip.left + grip.width).toBeLessThanOrEqual(whole.left + whole.width);
    expect(
      grip.left >= name.left + name.width - 0.5 || grip.left + grip.width <= name.left + 0.5,
    ).toBe(true);
  });

test("EC-DBX-137 board: a choice keeps the color of its dot in a column of any color", async ({
  page,
}) => {
  await open(page, "?view=board");
  const seen = await page
    .locator(".satrain-db-column:has(.satrain-db-card .satrain-db-chip)")
    .first()
    .evaluate((column) => {
      const chip = column.querySelector(".satrain-db-card .satrain-db-chip");
      if (!chip) return [];
      chip.setAttribute("data-color", "teal");
      return ["gray", "orange", "yellow", "purple"].map((tint) => {
        column.setAttribute("data-tint", tint);
        return getComputedStyle(chip, "::before").backgroundColor;
      });
    });
  expect(seen).toHaveLength(4);
  expect(new Set(seen).size).toBe(1);
});

/**
 * Press, move and release within one task: no frame is drawn in between, and the last move stops short of the release.
 * Browsers differ in how many moves and frames they fit into a quick drag; where it lands must not.
 */
async function flick(page: Page, from: Locator, to: Locator, dy = 0): Promise<void> {
  const a = await box(from);
  const b = await box(to);
  const [x1, y1] = [a.left + a.width / 2, a.top + a.height / 2];
  const [x2, y2] = [b.left + b.width / 2, b.top + b.height / 2 + dy];
  await page.evaluate(
    ([x1, y1, x2, y2]) => {
      const fire = (type: string, x: number, y: number): void => {
        document.elementFromPoint(x, y)?.dispatchEvent(
          new PointerEvent(type, {
            clientX: x,
            clientY: y,
            button: 0,
            pointerId: 1,
            pointerType: "mouse",
            isPrimary: true,
            bubbles: true,
            cancelable: true,
          }),
        );
      };
      fire("pointerdown", x1, y1);
      fire("pointermove", x1 + (x2 - x1) / 4, y1 + (y2 - y1) / 4);
      fire("pointerup", x2, y2);
    },
    [x1, y1, x2, y2] as const,
  );
}

test("EC-DBX-39 a quick release lands where the pointer was let go, not where the last move or frame saw it", async ({
  page,
}) => {
  const titles = (selector: string): Promise<string[]> => page.locator(selector).allInnerTexts();
  const third = (b: string[]): string[] => [b[1] ?? "", b[2] ?? "", b[0] ?? "", ...b.slice(3)];

  await open(page, "?view=list");
  const rows = await titles(".satrain-db-list__title");
  const items = page.locator(".satrain-db-list__row:not(.satrain-db-lift)");
  await flick(page, items.nth(0), items.nth(2), 4);
  await expect.poll(() => titles(".satrain-db-list__title")).toEqual(third(rows));

  await open(page);
  const columns = await headers(page);
  await flick(page, label(page, columns[0] ?? ""), label(page, columns[2] ?? ""));
  await expect.poll(() => headers(page)).toEqual(third(columns));

  await open(page, "?view=calendar");
  const event = page.locator(".satrain-db-cal-event:not(.satrain-db-lift)").first();
  const dayOf = (): Promise<number> =>
    event.evaluate((el) => Number(el.closest<HTMLElement>("[data-day]")?.dataset["day"]));
  const day = await dayOf();
  await flick(page, event, page.locator(`.satrain-db-cal-day[data-day="${day + 2 * 86_400_000}"]`));
  await expect.poll(dayOf).toBe(day + 2 * 86_400_000);
});

test("EC-DBX-40 capabilities off: list and gallery rows stay put and the + bar is gone", async ({
  page,
}) => {
  await open(page, "?view=list&caps=off");
  await expect(page.locator(".satrain-db-addrow")).toHaveCount(0);
  const titles = (): Promise<string[]> => page.locator(".satrain-db-list__title").allInnerTexts();
  const before = await titles();
  const items = page.locator(".satrain-db-list__row:not(.satrain-db-lift)");
  await drag(page, items.nth(0), items.nth(2), 4);
  expect(await titles()).toEqual(before);
});

test("EC-DBX-41 calendar: dragging across empty days creates an event spanning them; Esc cancels", async ({
  page,
}) => {
  await open(page, "?view=calendar");
  const day = (n: number): Locator =>
    page
      .locator(".satrain-db-cal-day:not([data-out])")
      .filter({ has: page.locator(".satrain-db-cal-num", { hasText: new RegExp(`^${n}$`) }) })
      .first();
  const events = page.locator(".satrain-db-cal-event:not(.satrain-db-lift)");
  const before = await events.count();
  const a = await box(day(17));
  const b = await box(day(19));
  await page.mouse.move(a.left + a.width / 2, a.top + a.height - 8);
  await page.mouse.down();
  await page.mouse.move(b.left + b.width / 2, b.top + b.height - 8, { steps: 8 });
  await expect(page.locator(".satrain-db-cal-day[data-range]")).toHaveCount(3);
  await page.mouse.up();
  await expect(events).toHaveCount(before + 1);
  await expect(page.locator(".satrain-db-popover, [role=dialog]").first()).toBeVisible(); // the new event opens its popover
  await page.keyboard.press("Escape");
  // Esc cancels a drag in progress.
  const c = await box(day(24));
  const d = await box(day(26));
  await page.mouse.move(c.left + c.width / 2, c.top + c.height - 8);
  await page.mouse.down();
  await page.mouse.move(d.left + d.width / 2, d.top + d.height - 8, { steps: 6 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(events).toHaveCount(before + 1);
  await expect(page.locator(".satrain-db-cal-day[data-range]")).toHaveCount(0);
});

test("EC-DBX-42 time grid: dragging down an empty column creates a timed event for the covered slots", async ({
  page,
}) => {
  await page.goto("/database.html?timed&view=calendar");
  await expect(page.locator(".satrain-db-tg")).toBeVisible();
  const col = page.locator('.satrain-db-tg-col[aria-label*="Mar 13"]');
  await col.scrollIntoViewIfNeeded();
  const b = await box(col);
  const x = b.left + b.width / 2;
  const y = b.top + 48 * 11; // 11:00 on the grid (the visible part starts around 08:00)
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 96, { steps: 8 }); // two hours
  await expect(page.locator(".satrain-db-tg-range")).toBeVisible();
  await page.mouse.up();
  const created = page.locator(".satrain-db-tg-event").filter({ hasText: /11:00\s?AM/ });
  await expect(created).toHaveCount(1);
  await expect(created).toHaveAttribute("aria-label", /11:00\s?AM.*1:00\s?PM/);
});

test("EC-DBX-43 timeline: the new-item lane creates an item by dragging across days (click = one day); capabilities hide it", async ({
  page,
}) => {
  await open(page, "?view=timeline");
  const bars = page.locator(".satrain-db-tl-bar");
  const before = await bars.count();
  const lane = page.locator(".satrain-db-tl-newlane");
  await lane.scrollIntoViewIfNeeded();
  const b = await box(lane);
  const view = await box(page.locator(".satrain-db-tl-scroll"));
  const y = b.top + b.height / 2;
  const x = Math.max(b.left, view.left + 260) + 20; // inside the visible part of the lane
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 14 * 6, y, { steps: 8 }); // six days at the default week zoom
  await expect(page.locator(".satrain-db-tl-ghost")).toBeVisible();
  await page.mouse.up();
  await expect(bars).toHaveCount(before + 1);
  // The created bar spans about a week (6 days drag = 7 inclusive days).
  const widths = await bars.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  expect(Math.max(...widths)).toBeGreaterThan(14 * 6);
  await open(page, "?view=timeline&caps=off");
  await expect(page.locator(".satrain-db-tl-newlane")).toHaveCount(0);
});

test("EC-DBX-45 a relation can be made two-way from the field editor: the related database gets the paired field, filled from the existing links", async ({
  page,
}) => {
  await open(page, "?relations");
  const tasksDb = page.locator(".satrain-database").nth(0);
  const projectsDb = page.locator(".satrain-database").nth(1);
  await expect(tasksDb.locator(".satrain-db-th__name", { hasText: "Projects" })).toHaveCount(0);
  await projectsDb
    .locator(".satrain-db-th", { hasText: "Tasks" })
    .first()
    .getByRole("button", { name: "Column menu" })
    .click();
  await page.getByRole("menuitem", { name: "Edit field" }).click();
  await page.getByLabel("Also show on the related database").check();
  await page.getByLabel("Name on the related database").fill("Project");
  await page.getByRole("button", { name: "Save" }).click();
  const header = tasksDb.locator(".satrain-db-th__name", { hasText: "Project" });
  await expect(header).toHaveCount(1);
  // The task "Write the spec" was linked from Apollo, so the new column shows Apollo for it.
  await header.scrollIntoViewIfNeeded();
  const col = await tasksDb
    .locator(".satrain-db-th")
    .evaluateAll((els) => els.findIndex((el) => el.textContent?.includes("Project")) - 1);
  await expect(tasksDb.locator(`.satrain-db-td[data-cell="0:${col}"]`)).toContainText("Apollo");
});

for (const theme of ["light", "dark"] as const) {
  for (const rtl of [false, true]) {
    test(`EC-DBX-36 table handles are accessible ${theme}/${rtl ? "ar" : "en"}`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme: theme });
      await open(page, rtl ? "?rtl" : "");
      await settled(page);
      const results = await new AxeBuilder({ page })
        .include(".satrain-database")
        .disableRules(["region"])
        .analyze();
      expect(results.violations).toEqual([]);
    });
  }
}

test("EC-DBX-46 timeline hour zoom: timed bars sit at their time (40 px per hour), Alt+Arrow moves by 15 minutes, a drag snaps to 15 minutes", async ({
  page,
}) => {
  await page.goto("/database.html?timed&view=timeline");
  await expect(page.locator(".satrain-db-timeline")).toBeVisible();
  await page.getByRole("button", { name: /^Zoom/ }).click();
  await page.getByRole("menuitemradio", { name: "Hour" }).click();
  const spec = page.locator('.satrain-db-tl-bar[aria-label^="Write the spec"]');
  const design = page.locator('.satrain-db-tl-bar[aria-label^="Design the home screen"]');
  const deploy = page.locator('.satrain-db-tl-bar[aria-label^="Set up the deploy pipeline"]');
  await spec.scrollIntoViewIfNeeded();
  const a = await box(spec);
  const b = await box(design);
  // 09:00–10:30 is 90 minutes = 60 px; 10:00–11:00 = 40 px; the start-only deploy task lasts an hour.
  expect(Math.round(a.width)).toBe(60);
  expect(Math.round(b.width)).toBe(40);
  expect(Math.round((await box(deploy)).width)).toBe(40);
  expect(Math.round(b.left - a.left)).toBe(40); // one hour later
  // Keyboard: Alt+ArrowRight moves the bar by 15 minutes (10 px).
  await design.focus();
  await page.keyboard.press("Alt+ArrowRight");
  await expect.poll(async () => Math.round((await box(design)).left - b.left)).toBe(10);
  // Drag: 25 px is 37.5 minutes → snaps to 45 minutes (30 px) from where it now is.
  const now = await box(design);
  await page.mouse.move(now.left + 20, now.top + now.height / 2);
  await page.mouse.down();
  await page.mouse.move(now.left + 20 + 25, now.top + now.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Math.round((await box(design)).left - now.left)).toBe(30);
  // One undo step each: two undos restore the original position.
  await design.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => Math.round((await box(design)).left - b.left)).toBe(0);
});

test.describe("EC-DBX-47 time grid touch drag", () => {
  test.use({ hasTouch: true });
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", CDP_ONLY);
  });

  async function touch(
    page: Page,
    points: readonly { x: number; y: number; wait?: number }[],
  ): Promise<void> {
    const cdp = await page.context().newCDPSession(page);
    const [first, ...rest] = points;
    if (!first) return;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: first.x, y: first.y }],
    });
    for (const p of rest) {
      if (p.wait) await page.waitForTimeout(p.wait);
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: p.x, y: p.y }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }

  test("a press-and-hold then a move reschedules by snapped minutes; a quick swipe does not", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 1000 });
    await page.goto("/database.html?timed&view=calendar");
    await expect(page.locator(".satrain-db-tg")).toBeVisible();
    const design = page.locator('.satrain-db-tg-event[aria-label^="Design the home screen"]');
    const label = (): Promise<string | null> => design.getAttribute("aria-label");
    expect(await label()).toMatch(/10:00\s?AM.*11:00\s?AM/);
    const b = await box(design);
    const x = b.left + b.width / 2;
    const y = b.top + 12;
    // A quick swipe over the event: scroll, no reschedule.
    await touch(page, [
      { x, y },
      { x, y: y + 30 },
      { x, y: y + 60 },
    ]);
    expect(await label()).toMatch(/10:00\s?AM.*11:00\s?AM/);
    // Hold (350 ms), then move down 24 px = 30 minutes. The swipe has scrolled the grid, some times until the event is
    // behind the names of the days: bring it back, and wait until it stands still.
    let top = Number.NaN;
    await expect(async () => {
      const last = top;
      top = (await box(design)).top;
      expect(top).toBe(last); // it glides on after the finger has left
    }).toPass({ intervals: [150] });
    await design.evaluate((el) => el.scrollIntoView({ block: "center" }));
    top = (await box(design)).top;
    const now = top + 12;
    await touch(page, [
      { x, y: now },
      { x, y: now + 2, wait: 500 },
      { x, y: now + 14 },
      { x, y: now + 24 },
    ]);
    await expect.poll(label).toMatch(/10:30\s?AM.*11:30\s?AM/);
  });
});

test.describe("EC-DBX-48 month calendar touch drag", () => {
  test.use({ hasTouch: true });
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", CDP_ONLY);
  });

  async function touch(
    page: Page,
    points: readonly { x: number; y: number; wait?: number }[],
  ): Promise<void> {
    const cdp = await page.context().newCDPSession(page);
    const [first, ...rest] = points;
    if (!first) return;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: first.x, y: first.y }],
    });
    for (const p of rest) {
      if (p.wait) await page.waitForTimeout(p.wait);
      await cdp.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: p.x, y: p.y }],
      });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }

  test("a press-and-hold then a move reschedules to another day; a quick swipe does not", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 1000 });
    await open(page, "?view=calendar");
    const event = page.locator(".satrain-db-cal-event:not(.satrain-db-lift)").first();
    await expect(event).toBeVisible();
    const dayOf = (): Promise<string | null> =>
      event.evaluate((el) => el.closest<HTMLElement>("[data-day]")?.dataset["day"] ?? null);
    const first = await dayOf();
    const b = await box(event);
    const x = b.left + b.width / 2;
    const y = b.top + b.height / 2;
    // Two cells to the right on the same week row (one column is about a seventh of the grid).
    const grid = await box(page.locator(".satrain-db-cal-day").first());
    const dx = grid.width * 2;
    // A quick swipe over the event: no reschedule.
    await touch(page, [
      { x, y },
      { x: x + dx / 2, y },
      { x: x + dx, y },
    ]);
    expect(await dayOf()).toBe(first);
    // Hold, then move two days.
    await touch(page, [
      { x, y },
      { x: x + 2, y, wait: 500 },
      { x: x + dx / 2, y },
      { x: x + dx, y },
    ]);
    await expect.poll(dayOf).not.toBe(first);
  });
});

test.describe("EC-DBX-49 timeline pinch zoom", () => {
  test.use({ hasTouch: true });
  test.beforeEach(({ browserName }) => {
    test.skip(browserName !== "chromium", CDP_ONLY);
  });

  const pressed = (page: Page): Locator => page.getByRole("button", { name: /^Zoom/ });

  test("spreading two fingers zooms in one level, pinching zooms out; Ctrl+wheel steps too", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 1000 });
    await open(page, "?view=timeline");
    await expect(page.locator(".satrain-db-tl-scroll")).toBeVisible();
    const start = (await pressed(page).textContent()) ?? "";
    const b = await box(page.locator(".satrain-db-tl-scroll"));
    const cx = b.left + b.width / 2;
    const cy = b.top + 80;
    const cdp = await page.context().newCDPSession(page);
    const fingers = (gap: number): { x: number; y: number; id: number }[] => [
      { x: cx - gap, y: cy, id: 1 },
      { x: cx + gap, y: cy, id: 2 },
    ];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(40) });
    for (const gap of [50, 65, 80, 100]) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(gap) });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => pressed(page).textContent()).not.toBe(start);
    const zoomedIn = await pressed(page).textContent();
    // Pinch back together: one level out again.
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(100) });
    for (const gap of [80, 60, 40]) {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(gap) });
    }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect.poll(async () => pressed(page).textContent()).not.toBe(zoomedIn);
    // Ctrl+wheel (trackpad pinch) steps one level per 120 px of travel.
    const before = await pressed(page).textContent();
    await page.mouse.move(cx, cy);
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, -130);
    await page.keyboard.up("Control");
    await expect.poll(async () => pressed(page).textContent()).not.toBe(before);
  });
});

test("EC-DBX-50 a row's own time zone is shown beside the grid time (view zone UTC, event in New York)", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto("/database.html?timed&zones&view=calendar");
  await expect(page.locator(".satrain-db-tg")).toBeVisible();
  const design = page.locator('.satrain-db-tg-event[aria-label^="Design the home screen"]');
  await expect(design.locator(".satrain-db-tg-home")).toHaveText("6:00 AM New York");
  await expect(design).toHaveAttribute("aria-label", /6:00 AM New York/);
  // Events without a zone of their own show nothing extra.
  const other = page.locator('.satrain-db-tg-event[aria-label^="Write the spec"]');
  if ((await other.count()) > 0) await expect(other.locator(".satrain-db-tg-home")).toHaveCount(0);
  await settled(page);
  await page.screenshot({ path: ".screenshots/database-direct/calendar-home-zone-light-en.png" });
});

test("Esc cancels moving a row, resizing a column and dragging a timeline bar, and stays in the block", async ({
  page,
}) => {
  /** Drag `from` by `dx, dy`, press Esc before the release. */
  const cancelled = async (from: Locator, dx: number, dy: number): Promise<void> => {
    const b = await box(from);
    await page.mouse.move(b.left + b.width / 2, b.top + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.left + b.width / 2 + dx, b.top + b.height / 2 + dy, { steps: 6 });
    await page.keyboard.press("Escape");
    await page.mouse.up();
  };
  await open(page);
  await page.getByRole("button", { name: /^Sort/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Remove/ })
    .first()
    .click();
  const names = page.locator('.satrain-db-body .satrain-db-td[data-cell$=":0"]');
  const before = await names.allInnerTexts();
  await names.first().hover();
  await cancelled(page.locator(".satrain-db-grip").first(), 0, 90);
  expect(await names.allInnerTexts()).toEqual(before);
  await expect(page.locator(".satrain-db-drop")).toHaveCount(0);
  const th = page.locator(".satrain-db-th").nth(1);
  const width = (await box(th)).width;
  await cancelled(page.locator(".satrain-db-th__resize").first(), 80, 0);
  expect((await box(th)).width).toBe(width);
  await open(page, "?view=timeline");
  const bar = page.locator(".satrain-db-tl-bar").first();
  const at = (await box(bar)).left;
  await cancelled(bar, 90, 0);
  expect((await box(bar)).left).toBe(at);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

for (const rtl of [false, true])
  test(`the timeline opens at today: its bars never jump there (${rtl ? "ar" : "en"})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 1000 });
    // Where the first bar is in every frame that is drawn.
    await page.addInitScript(() => {
      const seen: number[] = [];
      (window as unknown as { __bars: number[] }).__bars = seen;
      const look = (): void => {
        const bar = document.querySelector<HTMLElement>(".satrain-db-tl-bar");
        if (bar) seen.push(Math.round(bar.getBoundingClientRect().left));
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.goto(`/database.html?view=timeline${rtl ? "&rtl" : ""}`);
    await expect(page.locator(".satrain-db-tl-bar").first()).toBeVisible();
    const bars = (): Promise<number[]> =>
      page.evaluate(() => (window as unknown as { __bars: number[] }).__bars);
    await expect.poll(async () => (await bars()).length).toBeGreaterThan(10);
    expect([...new Set(await bars())]).toHaveLength(1);
  });

test("EC-DBX-64 fields are dragged into another order and switched off without losing their place", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/database.html?view=table");
  await page.getByRole("button", { name: "Fields", exact: true }).click();
  const lines = page.locator(".satrain-db-fields__line");
  await expect(lines.first()).toHaveText("Name");
  const from = await box(lines.nth(1));
  const to = await box(lines.nth(3));
  await page.mouse.move(from.left + 40, from.top + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.left + 40, to.top + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(lines.nth(3)).toHaveText("Status");
  // The drag did not press the switch.
  const status = page.getByRole("checkbox", { name: "Status" });
  await expect(status).toBeChecked();
  await status.click();
  await expect(page.getByRole("columnheader", { name: /Status/ })).toHaveCount(0);
  await expect(lines.nth(3)).toHaveText("Status");
  await status.click();
  await expect(page.getByRole("columnheader", { name: /Status/ })).toHaveCount(1);
  await expect(lines.nth(3)).toHaveText("Status");
  await status.press("Alt+ArrowUp");
  await expect(lines.nth(2)).toHaveText("Status");
  await expect(status).toBeFocused();
});

test("EC-DBX-65 a filter starts with the field, and text is looked for as it is typed", async ({
  page,
}) => {
  await page.goto("/database.html?view=table");
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await page.getByRole("menuitem", { name: "Name" }).click();
  await page.keyboard.type("spec");
  const names = page.locator(".satrain-db-td[data-cell$=':0']");
  await expect(names).toHaveCount(1);
  await expect(names).toContainText("Write the spec");
  await page.getByRole("button", { name: "Remove filter", exact: true }).click();
  await expect(names).toHaveCount(6);
  await expect(page.getByRole("dialog", { name: "Filters" })).toHaveCount(0);
});

test("EC-DBX-100 an item of the calendar is carried to its new day and settles there; Esc brings it back", async ({
  page,
}) => {
  await open(page, "?view=calendar");
  const item = page.locator(".satrain-db-cal-event:not(.satrain-db-lift)").first();
  const id = (await item.getAttribute("data-event")) ?? "";
  const mine = page.locator(`[data-event="${id}"]`).first();
  const dayOf = (): Promise<number> =>
    mine.evaluate((el) => Number(el.closest<HTMLElement>("[data-day]")?.dataset["day"]));
  const day = await dayOf();
  const a = await box(item);
  const from = { x: a.left + 12, y: a.top + a.height / 2 };
  const cell = await box(page.locator(`[data-day="${day}"]`).first());
  const carry = async (): Promise<void> => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 5, from.y + cell.height + 5, { steps: 8 });
    const copy = await box(page.locator(".satrain-db-lift"));
    expect(copy.left).toBeCloseTo(a.left + 5, 0);
    expect(copy.top).toBeCloseTo(a.top + cell.height + 5, 0);
    expect(copy.width).toBeCloseTo(a.width, 0);
  };
  await carry();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator(".satrain-db-lift")).toHaveCount(0);
  expect(await dayOf()).toBe(day);
  await carry();
  await page.mouse.up();
  await expect.poll(async () => Math.round(((await dayOf()) - day) / 86_400_000)).toBe(7);
  await expect(page.locator(".satrain-db-lift, [data-landing]")).toHaveCount(0);
});
