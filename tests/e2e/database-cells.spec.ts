import { expect, type Locator, type Page } from "@playwright/test";
import { box } from "./helpers.ts";
import { test } from "./test.ts";

/** The cells of a table by hand: every kind of value is typed, pressed, copied and dropped without losing any of it. */
const FIELDS = [
  { id: "name", name: "Name", type: "text" },
  {
    id: "status",
    name: "Status",
    type: "select",
    options: [{ id: "a", label: "To do", color: "gray" }],
  },
  { id: "price", name: "Price", type: "number", format: "currency", currency: "USD", precision: 2 },
  { id: "part", name: "Part", type: "number", format: "percent" },
  { id: "due", name: "Due", type: "date" },
  { id: "ok", name: "Approved", type: "checkbox" },
  { id: "who", name: "People", type: "person" },
  { id: "files", name: "Files", type: "files" },
  { id: "stars", name: "Rating", type: "rating" },
  { id: "tel", name: "Phone", type: "phone" },
] as const;
type Id = (typeof FIELDS)[number]["id"];
const FULL = {
  name: "Launch, then rest",
  status: "a",
  price: 1200,
  part: 0.1,
  due: "2026-03-04",
  ok: true,
  who: ["Sara", "Omar"],
  files: [{ name: "a.png", url: "https://example.com/a.png" }],
  stars: 3,
  tel: "+966 55 123 4567",
};

async function open(page: Page, ar = false): Promise<void> {
  await page.setViewportSize({ width: 1700, height: 900 });
  await page.route("https://example.com/**", (r) => r.abort());
  await page.goto(`/database.html?own&diagnostics${ar ? "&rtl" : ""}`);
  await expect(page.locator(".satrain-prose").first()).toHaveAttribute("contenteditable", "true");
  await page.waitForFunction(() => window.__satrain?.["db"] !== undefined);
  await page.evaluate(
    ([fields, full]) => {
      const rows = [full, { name: "Second" }, {}].map((values, i) => ({
        id: `r${i}`,
        values,
        order: i + 1,
        createdAt: 0,
        updatedAt: 0,
      }));
      const columns = fields.map((f) => ({ field: f.id, width: 130 }));
      const data = {
        schema: {
          id: "d",
          name: "Plans",
          version: 1,
          fields,
          views: [
            {
              id: "v",
              name: "Table",
              type: "table",
              visibleFields: fields.map((f) => f.id),
              columns,
            },
          ],
        },
        rows,
      };
      window.__satrain?.["db"]?.setContent({
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Before" }] },
          { type: "database", attrs: { databaseId: "d", viewId: "v", data } },
          { type: "paragraph", content: [{ type: "text", text: "After" }] },
        ],
      } as never); // as-ok: a document of the test
    },
    [FIELDS, FULL] as const,
  );
  await expect(cell(page, 0, "name")).toContainText("Launch");
}
const cell = (page: Page, row: number, id: Id): Locator =>
  page.locator(`.satrain-db-td[data-cell="${row}:${FIELDS.findIndex((f) => f.id === id)}"]`);
const stored = (page: Page, row: number, id: Id): Promise<unknown> =>
  page.evaluate(
    ([row, id]) => {
      const doc = window.__satrain?.["db"]?.getJSON() as unknown as {
        content: {
          type: string;
          attrs?: { data?: { rows: { values: Record<string, unknown> }[] } };
        }[];
      }; // as-ok: what is read here
      const data = doc.content.find((n) => n.type === "database")?.attrs?.data;
      return data?.rows[row]?.values[id] ?? null;
    },
    [row, id] as const,
  );

test.beforeEach(async ({ context, browserName }) => {
  if (browserName === "chromium")
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
});

test("EC-DBX-80 every kind of cell is copied and pasted exactly, as one step to undo", async ({
  page,
}) => {
  await open(page);
  await cell(page, 0, "name").click();
  await page.keyboard.press("Shift+End");
  await page.keyboard.press("ControlOrMeta+c");
  await cell(page, 2, "name").click();
  await page.keyboard.press("ControlOrMeta+v");
  for (const { id } of FIELDS)
    await expect.poll(() => stored(page, 2, id), { message: id }).toEqual(FULL[id]);
  await page.keyboard.press("ControlOrMeta+z");
  for (const { id } of FIELDS)
    await expect.poll(() => stored(page, 2, id), { message: id }).toBeNull();
  // Empty cells empty what they are pasted over.
  await cell(page, 1, "status").click();
  await page.keyboard.press("Shift+End");
  await page.keyboard.press("ControlOrMeta+c");
  await cell(page, 0, "status").click();
  await page.keyboard.press("ControlOrMeta+v");
  await expect.poll(() => stored(page, 0, "ok")).toBeNull();
  expect(await stored(page, 0, "name")).toBe(FULL.name);
});

test("EC-DBX-82 a new choice joins the list, and what fits no column is said", async ({ page }) => {
  await open(page);
  await cell(page, 1, "status").click();
  await page.evaluate(() => {
    const data = new DataTransfer();
    data.setData("text/plain", "Blocked\t$1,300.50\t55%\tMar 9, 2026\nto do\tsoon\t\tsoon");
    document.activeElement?.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
    );
  });
  await expect(cell(page, 1, "status")).toHaveText("Blocked");
  await expect(cell(page, 2, "status")).toHaveText("To do");
  await expect(page.locator(".satrain-db-unsaved")).toHaveText(
    "2 values did not fit their columns",
  );
  expect(await stored(page, 1, "price")).toBe(1300.5);
  expect(await stored(page, 1, "part")).toBe(0.55);
  expect(await stored(page, 1, "due")).toBe("2026-03-09");
  await expect(page.locator(".satrain-db-unsaved")).toHaveCount(0, { timeout: 10_000 });
});

for (const ar of [false, true])
  test(`EC-DBX-83 boxes, stars, percent and people by hand (${ar ? "Arabic" : "English"})`, async ({
    page,
  }) => {
    await open(page, ar);
    // Two quick presses on a box end where they began.
    await cell(page, 0, "ok").getByRole("checkbox").dblclick();
    await page.waitForTimeout(100);
    expect(await stored(page, 0, "ok")).toBe(true);
    // The first press takes the cell, the second gives the stars; they do not move meanwhile.
    const star = cell(page, 0, "stars").locator(".satrain-db-star").nth(4);
    await star.scrollIntoViewIfNeeded();
    const before = await star.boundingBox();
    if (!before) throw new Error("no star");
    const at = [before.x + before.width / 2, before.y + before.height / 2] as const;
    await page.mouse.click(...at);
    await expect(cell(page, 0, "stars").getByRole("button")).toHaveCount(5);
    expect(await stored(page, 0, "stars")).toBe(3);
    const after = await star.boundingBox();
    expect(Math.abs((after?.x ?? 0) - before.x)).toBeLessThan(0.6);
    await page.mouse.click(...at);
    await expect.poll(() => stored(page, 0, "stars")).toBe(5);
    await page.keyboard.press("2");
    await expect.poll(() => stored(page, 0, "stars")).toBe(2);
    // Ten percent is written 10, and typed 55 is 55 percent. A number reads from the left in every language.
    await cell(page, 0, "part").dblclick();
    const input = cell(page, 0, "part").getByRole("textbox");
    await expect(input).toHaveValue("10");
    expect(await input.evaluate((el) => getComputedStyle(el).direction)).toBe("ltr");
    await input.fill("55");
    await page.keyboard.press("Enter");
    await expect.poll(() => stored(page, 0, "part")).toBe(0.55);
    // People stay when their list is only looked at, and a new one joins them.
    await cell(page, 0, "who").dblclick();
    await expect(page.locator(".satrain-db-picker .satrain-db-person")).toHaveCount(2);
    await page.locator(".satrain-prose > p").first().click();
    await expect(page.locator(".satrain-db-picker")).toHaveCount(0);
    expect(await stored(page, 0, "who")).toEqual(["Sara", "Omar"]);
    await cell(page, 0, "who").dblclick();
    await expect(page.locator(".satrain-db-picker input")).toBeFocused();
    await page.keyboard.type("Maha");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect.poll(() => stored(page, 0, "who")).toEqual(["Sara", "Omar", "Maha"]);
    // A phone number reads from the left in every language.
    await expect(cell(page, 0, "tel").getByRole("link")).toHaveAttribute("dir", "ltr");
  });

test("EC-DBX-84 files of a cell: picked, dropped, by a link, opened, removed", async ({ page }) => {
  await open(page);
  const file = (name: string) => ({ name, mimeType: "text/plain", buffer: Buffer.from(name) });
  const names = async (row: number): Promise<unknown> =>
    ((await stored(page, row, "files")) as { name: string }[] | null)?.map((f) => f.name) ?? null; // as-ok: files
  await cell(page, 1, "files").dblclick();
  const panel = page.locator(".satrain-db-files");
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    panel.getByRole("button", { name: "Add files" }).click(),
  ]);
  await chooser.setFiles(["1.txt", "2.txt", "3.txt"].map(file));
  await expect.poll(() => names(1)).toEqual(["1.txt", "2.txt", "3.txt"]);
  await panel.getByRole("textbox").fill("example.com/docs/a%20plan.pdf");
  await page.keyboard.press("Enter");
  await expect.poll(() => names(1)).toEqual(["1.txt", "2.txt", "3.txt", "a plan.pdf"]);
  await panel.getByRole("button", { name: "Remove 2.txt" }).click();
  await expect.poll(() => names(1)).toEqual(["1.txt", "3.txt", "a plan.pdf"]);
  await panel.getByRole("textbox").press("Escape");
  await expect(cell(page, 1, "files")).toBeFocused();
  // Dropped on a cell they go into it, not into the page.
  const blocks = await page.locator(".satrain-prose > *").count();
  await cell(page, 2, "files").evaluate((el) => {
    const data = new DataTransfer();
    for (const name of ["x.txt", "y.txt"])
      data.items.add(new File([name], name, { type: "text/plain" }));
    for (const type of ["dragover", "drop"])
      el.dispatchEvent(
        new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }),
      );
  });
  await expect.poll(() => names(2)).toEqual(["x.txt", "y.txt"]);
  await expect(page.locator(".satrain-prose > *")).toHaveCount(blocks);
});

test("EC-DBX-88 in Arabic amounts line up, and addresses and phone numbers read forward and keep their start", async ({
  page,
}) => {
  await open(page, true);
  await page.evaluate(() => {
    const editor = window.__satrain?.["db"];
    const doc = structuredClone(editor?.getJSON());
    const block = doc?.content?.find((n) => n.type === "database");
    const data = block?.attrs?.["data"] as {
      schema: { fields: { id: string }[]; views: { visibleFields: string[] }[] };
      rows: { values: Record<string, unknown> }[];
    };
    data.schema.fields.push({ id: "url", name: "الموقع", type: "url" } as never);
    data.schema.fields.push({
      id: "money",
      name: "المبلغ",
      type: "number",
      format: "currency",
      currency: "USD",
    } as never);
    for (const view of data.schema.views) view.visibleFields = ["name", "money", "url", "tel"];
    data.rows.forEach((row, i) => {
      row.values["money"] = i % 2 ? -45.25 : 1200;
      row.values["url"] = "https://example.com/a/very/long/path/to/a/page?with=parameters";
      row.values["tel"] = "+966 55 123 4567";
    });
    if (doc) editor?.setContent(doc);
  });
  const value = (row: number, col: number): Locator =>
    page.locator(`.satrain-db-td[data-cell="${row}:${col}"] .satrain-db-cell > *`);
  await expect(value(0, 1)).toHaveText("US$\u00a01,200.00");
  await expect(value(1, 1)).toHaveText("-US$\u00a045.25");
  const [a, b] = [await box(value(0, 1)), await box(value(1, 1))];
  expect(Math.abs(a.right - b.right)).toBeLessThan(0.6);
  /** Where a letter of the value is drawn. */
  const at = (l: Locator, letter: number): Promise<number> =>
    l.evaluate((el, i) => {
      const range = document.createRange();
      const text = el.firstChild;
      if (text) {
        range.setStart(text, i);
        range.setEnd(text, i + 1);
      }
      return range.getBoundingClientRect().left;
    }, letter);
  expect(await at(value(1, 1), 0), "the minus comes first").toBeLessThan(await at(value(1, 1), 1));
  expect(await at(value(0, 3), 0)).toBeLessThan(await at(value(0, 3), 5));
  // The address is cut at its end: its first letter is inside its box.
  const link = await box(value(0, 2));
  expect(await at(value(0, 2), 0)).toBeGreaterThanOrEqual(link.left - 0.6);
});

for (const phone of [false, true])
  test.describe(() => {
    test.use(phone ? { hasTouch: true, viewport: { width: 390, height: 844 } } : {});
    test(`EC-DBX-115 while its choices or its month are open, the cell they belong to is marked (${phone ? "finger" : "keys"})`, async ({
      page,
    }) => {
      await page.goto("/database.html?view=table");
      for (const at of ["1:1", "1:3"]) {
        const cell = page.locator(`.satrain-db-td[data-cell="${at}"]`);
        if (phone) await cell.tap();
        else {
          await cell.click();
          await page.keyboard.press("Enter");
        }
        await expect(page.getByRole("dialog")).toBeVisible();
        await expect(cell).toHaveCSS("outline-style", "solid");
        await page.keyboard.press("Escape");
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(page.locator(".satrain-db-td[data-open]")).toHaveCount(0);
      }
    });
  });
