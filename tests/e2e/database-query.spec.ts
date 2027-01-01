import { expect, type Locator, type Page, test } from "@playwright/test";
import { box } from "./helpers.ts";

const FIELDS = [
  { id: "name", name: "Name", type: "text" },
  { id: "part", name: "Part", type: "number", format: "percent" },
  { id: "sar", name: "Amount", type: "number", format: "currency", currency: "SAR" },
  { id: "who", name: "Owner", type: "person" },
  { id: "stars", name: "Stars", type: "rating" },
  { id: "files", name: "Files", type: "files" },
  {
    id: "step",
    name: "Step",
    type: "select",
    options: [
      { id: "z", label: "To do", color: "gray" },
      { id: "y", label: "Doing", color: "blue" },
      { id: "x", label: "Done", color: "green" },
    ],
  },
];
const ROWS = [
  { name: "One", part: 0.5, sar: 1200, who: ["Sara"], stars: 3, step: "x" },
  { name: "Two", part: 0.055, sar: -45.25, who: ["Omar", "Sara"], step: "z" },
  { name: "Three", part: 1, sar: 89.5, who: ["Lina"], stars: 1, step: "y" },
];

async function open(
  page: Page,
  address: string,
  view: object = {},
  table: readonly object[] = ROWS,
  schema: readonly { readonly id: string }[] = FIELDS,
): Promise<void> {
  await page.goto(address);
  await page.waitForFunction(() => Object.keys(window.__satrain ?? {}).length > 0);
  await page.evaluate(
    ([fields, values, over]) => {
      const visibleFields = fields.map((f) => f.id);
      const v = { id: "v", name: "All", type: "table", visibleFields, ...over };
      const rows = values.map((value, i) => ({
        id: `r${i}`,
        values: value,
        order: i + 1,
        createdAt: 0,
        updatedAt: 0,
      }));
      const data = { schema: { name: "Work", fields, views: [v] }, rows };
      Object.values(window.__satrain ?? {})[0]?.setContent({
        type: "doc",
        content: [
          { type: "paragraph" },
          { type: "database", attrs: { databaseId: "work", viewId: "v", data } },
        ],
      });
    },
    [schema, table, view] as const,
  );
  await expect(page.locator(".satrain-db-tabs")).toBeVisible();
}

const OWN = "/database.html?own&diagnostics";
const names = (page: Page): Locator => page.locator('.satrain-db-td[data-cell$=":0"]');
const heads = (page: Page): Locator => page.locator(".satrain-db-group");
async function filterBy(page: Page, field: string): Promise<Locator> {
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  await page.locator("[role=menu] [role^=menuitem]").filter({ hasText: field }).click();
  return page.locator(".satrain-db-condition__value");
}

test("EC-DBX-92 a share is filtered as it is read: 50, not 0.5", async ({ page }) => {
  await open(page, OWN);
  const value = await filterBy(page, "Part");
  await value.locator("input").fill("50");
  await expect(names(page)).toHaveText(["One"]);
  await value.locator("input").fill("5.5");
  await expect(names(page)).toHaveText(["Two"]);
  await expect(page.locator(".satrain-db-active__chip")).toContainText("5.5%");
});

for (const rtl of [false, true])
  test(`EC-DBX-92 the number of a share and its sign stand together where the line starts (${rtl ? "ar" : "en"})`, async ({
    page,
  }) => {
    const filter = {
      kind: "group",
      mode: "and",
      items: [{ kind: "condition", field: "part", op: "gte", value: 0.55 }],
    };
    await open(page, OWN + (rtl ? "&rtl" : ""), { filter });
    await page.getByRole("button", { name: rtl ? "تصفية" : "Filter", exact: true }).click();
    // The sign's box holds the number too (unseen) where the line runs from left to right. Both in one look: the panel
    // may still be on its way to its place.
    const { gap, width } = await page.locator(".satrain-db-percent").evaluate((el, ar) => {
      const [input, sign] = [...el.children].map((c) => c.getBoundingClientRect());
      if (!input || !sign) return { gap: Number.NaN, width: 0 };
      return {
        gap: ar ? input.right - sign.right : sign.left - input.left,
        width: sign.width,
      };
    }, rtl);
    expect(Math.abs(gap)).toBeLessThan(3);
    expect(width).toBeLessThan(80);
  });

test("EC-DBX-96 every row at hand: the scroll bar is true at once and a jump key goes to the real edge", async ({
  page,
}) => {
  const many = Array.from({ length: 900 }, (_, i) => ({ name: `Row ${i + 1}`, stars: 1 }));
  await open(page, OWN, {}, many);
  const cell = (at: string): Locator => page.locator(`.satrain-db-td[data-cell="${at}"]`);
  await cell("0:0").click();
  await page.keyboard.press("ControlOrMeta+ArrowDown");
  await expect(cell("899:0")).toBeFocused();
  await expect(cell("899:0")).toHaveText("Row 900");
  await page.keyboard.press("ControlOrMeta+ArrowRight");
  await expect(cell(`899:${FIELDS.length - 1}`)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+ArrowUp");
  await expect(cell(`0:${FIELDS.length - 1}`)).toBeFocused();
});

for (const width of [390, 1200])
  test(`EC-DBX-97 a long group name is one line, and its count stays in sight (${width})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const long = `https://example.com/${"a-very-long-path/".repeat(9)}`;
    const rows = [{ name: long, stars: 1 }, { name: "Short" }];
    const seen = async (count: Locator, name: Locator, frame: Locator): Promise<void> => {
      const [n, c, f] = [await box(name), await box(count), await box(frame)];
      expect(n.height).toBeLessThan(30);
      expect(c.left + c.width).toBeLessThanOrEqual(f.left + f.width + 1);
    };
    const name = page.locator(".satrain-db-group__name").filter({ hasText: "https" });
    const count = page.locator(".satrain-db-group__count").first();
    await open(page, OWN, { group: { field: "name" } }, rows);
    await seen(count, name, page.locator(".satrain-db-scroll"));
    await open(page, OWN, { type: "board", group: { field: "name" } }, rows);
    const column = page.locator(".satrain-db-column").first();
    await seen(count, name, column);
    const before = await box(column);
    await column.locator(".satrain-db-column__toggle").click();
    await expect(column.locator(".satrain-db-card")).toHaveCount(0);
    expect((await box(column)).width).toBeLessThanOrEqual(before.width + 1);
    await seen(count, name, column);
  });

test("EC-DBX-92 people are picked from a list, and the filter knows them", async ({ page }) => {
  await open(page, OWN);
  const value = await filterBy(page, "Owner");
  await value.locator("button").click();
  await expect(page.getByRole("option")).toHaveCount(3);
  await page.getByPlaceholder("Find a person").fill("sar");
  await page.getByRole("option", { name: "Sara" }).click();
  await expect(names(page)).toHaveText(["One", "Two"]);
  await expect(page.locator(".satrain-db-active__chip")).toContainText("Sara");
});

test("EC-DBX-92 groups stand in the order of their values and are headed by what cells show", async ({
  page,
}) => {
  const group = async (field: string, dir?: string): Promise<void> => {
    const sort = dir ? [{ field, dir }] : [];
    await open(page, OWN, { group: { field }, sort });
  };
  await group("part");
  await expect(heads(page)).toHaveText([/^5\.5%/, /^50%/, /^100%/]);
  await group("part", "desc");
  await expect(heads(page)).toHaveText([/^100%/, /^50%/, /^5\.5%/]);
  await group("step");
  await expect(heads(page)).toHaveText([/^To do/, /^Doing/, /^Done/]);
  await group("stars");
  await expect(heads(page)).toHaveCount(3);
  await expect(
    heads(page).first().locator("svg[data-on], [data-on] svg, [data-on]"),
  ).not.toHaveCount(0);
  await expect(heads(page).last()).toContainText("No Stars");
});

test("EC-DBX-93 the minus of riyals stands at the digits and the digits line up", async ({
  page,
}) => {
  await open(page, `${OWN}&rtl`, { summary: { sar: "min" } });
  /** Where a character of a cell is drawn. */
  const at = (cell: Locator, chars: string): Promise<number> =>
    cell.evaluate((el, any) => {
      const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const i = [...(n.textContent ?? "")].findLastIndex((c) => any.includes(c));
        if (i < 0) continue;
        const range = document.createRange();
        range.setStart(n, i);
        range.setEnd(n, i + 1);
        return range.getBoundingClientRect().left;
      }
      return Number.NaN;
    }, chars);
  const debt = page.locator('.satrain-db-td[data-cell="1:2"]');
  const sum = page.locator(".satrain-db-td--sum[data-sum]");
  for (const cell of [debt, sum]) {
    const [letter, minus, digit] = [
      await at(cell, "ر\u20c1"),
      await at(cell, "-"),
      await at(cell, "4"),
    ];
    expect(letter, "the currency on the left").toBeLessThan(minus);
    expect(minus).toBeLessThan(digit);
    expect(digit - minus, "nothing between the minus and the digits").toBeLessThan(10);
  }
  const points = [];
  for (const i of [0, 1, 2])
    points.push(await at(page.locator(`.satrain-db-td[data-cell="${i}:2"]`), "."));
  expect(Math.max(...points) - Math.min(...points)).toBeLessThan(1);
});

test("EC-DBX-94 a failed upload is told once: in the open list, or by a notice when it is closed", async ({
  page,
}) => {
  await open(page, "/?full&media=fail");
  const cell = page.locator('.satrain-db-td[data-cell="0:5"]');
  const file = { name: "one.txt", mimeType: "text/plain", buffer: Buffer.from("one") };
  const toast = page.locator(".satrain-toast");
  /** The part of the notice that can be seen. */
  const seen = (): Promise<string> => toast.first().evaluate((el) => getComputedStyle(el).clipPath);
  await cell.dblclick();
  await page.locator(".satrain-db-files input[type=file]").setInputFiles(file);
  await expect(page.locator(".satrain-db-files__one[data-failed]")).toHaveCount(1);
  await expect(toast, "still there for a screen reader").toHaveCount(1);
  expect(await seen()).toBe("inset(50%)");
  await page.keyboard.press("Escape");
  await expect(page.locator(".satrain-db-files")).toHaveCount(0);
  await cell.click();
  await page.keyboard.press("Enter");
  await page
    .locator(".satrain-db-files input[type=file]")
    .setInputFiles({ ...file, name: "two.txt" });
  await page.keyboard.press("Escape");
  await expect(toast.filter({ hasText: "two.txt" })).toHaveCount(1);
  expect(await seen()).toBe("none");
});

test("EC-DBX-95 a board stands by every field, and a dragged card gets the value of its column", async ({
  page,
}) => {
  const values = (name: string): Promise<unknown> =>
    page.evaluate((n) => {
      const [, database] = Object.values(window.__satrain ?? {})[0]?.getJSON().content ?? [];
      const data = database?.attrs?.["data"] as { rows: { values: { name: string } }[] }; // as-ok: set by the test
      return data.rows.find((r) => r.values.name === n)?.values;
    }, name);
  const carry = async (card: string, column: string): Promise<void> => {
    const a = await box(page.locator(".satrain-db-card").filter({ hasText: card }).first());
    const b = await box(page.locator(".satrain-db-column").filter({ hasText: column }).first());
    await page.mouse.move(a.left + 30, a.top + 12);
    await page.mouse.down();
    await page.mouse.move(b.left + b.width / 2, b.top + 70, { steps: 8 });
    await page.mouse.up();
  };
  await open(page, OWN, { type: "board", group: { field: "who" } });
  await expect(page.locator(".satrain-db-column")).toHaveCount(3);
  await expect(page.locator(".satrain-db-column__toggle").first()).toContainText("Lina");
  await carry("Three", "Omar");
  await expect.poll(() => values("Three")).toMatchObject({ who: ["Omar"] });
  await open(page, OWN, { type: "board", group: { field: "stars" } });
  await carry("One", "Three");
  await expect.poll(() => values("One")).toMatchObject({ stars: 1 });
  await open(page, OWN, { type: "board", group: { field: "part" } });
  await expect(page.locator(".satrain-db-column__toggle")).toHaveText([/^5\.5%/, /^50%/, /^100%/]);
  await carry("Three", "One");
  await expect.poll(() => values("Three")).toMatchObject({ part: 0.5 });
  // The name is what a card is: it does not change by where the card stands.
  await open(page, OWN, { type: "board", group: { field: "name" } });
  await carry("One", "Two");
  await page.waitForTimeout(300);
  expect(await values("One")).toMatchObject({ name: "One" });
  await expect(page.locator(".satrain-db-column__more")).toHaveCount(0);
});

for (const rtl of [false, true])
  for (const type of ["board", "calendar", "timeline"])
    test(`EC-DBX-126 a search leads to what it found in a ${type} (${rtl ? "ar" : "en"})`, async ({
      page,
    }) => {
      const day = (n: number): string =>
        new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
      const fields = [...FIELDS, { id: "day", name: "Day", type: "date" }];
      const rows = [
        ...Array.from({ length: 40 }, (_, i) => ({ name: `Near ${i}`, step: "z", day: day(0) })),
        { name: "Falcon", step: "x", day: day(200) },
        { name: "Falcon two", step: "x", day: day(400) },
      ];
      await page.setViewportSize({ width: 390, height: 844 });
      const config = { dateField: "day", startField: "day" };
      const group = type === "board" ? { group: { field: "step" } } : {};
      await open(page, OWN + (rtl ? "&rtl" : ""), { type, config, ...group }, rows, fields);
      const search = page.locator(".satrain-db-search input");
      await page.locator(".satrain-db-search").first().click();
      await search.fill("falc");
      const found = page.locator('[data-row="r40"], [data-event="r40"]').first();
      await expect(found).toBeInViewport({ ratio: 0.5 });
      await expect(search).toBeFocused();
    });
