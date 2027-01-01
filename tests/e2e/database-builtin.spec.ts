import { expect, type Locator, type Page, test } from "@playwright/test";

/** An editor that nobody gave a database: `/`, a name, a row, and everything is in the document. */
const block = (page: Page): Locator => page.locator(".pg-doc .satrain-prose .satrain-database");
const isCode = (url: string): boolean => /packages\/database\/src\//.test(url);
const text = (page: Page): Locator => page.locator(".pg-doc .satrain-prose > p").first();

/** Everything of the views that was asked for. */
function requests(page: Page): readonly string[] {
  const asked: string[] = [];
  page.on("request", (r) => {
    if (isCode(r.url())) asked.push(r.url());
  });
  return asked;
}
async function open(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.locator(".pg-doc .satrain-prose")).toHaveAttribute("contenteditable", "true");
  await page.waitForLoadState("networkidle"); // the parts of the editor itself
}
async function search(page: Page, name: "Board" | "Gallery"): Promise<void> {
  await text(page).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type(`/${name.toLowerCase()}`);
  await expect(page.getByRole("option", { name, exact: true })).toBeVisible();
}
async function pick(page: Page, name: "Board" | "Gallery"): Promise<void> {
  await search(page, name);
  await page.keyboard.press("Enter");
}
/** Name and number of rows of what is in the document. */
const stored = (page: Page): Promise<unknown[]> =>
  page.evaluate(() => {
    const doc = window.__satrain?.["doc"]?.getJSON() as unknown as {
      content: { type: string; attrs?: { data?: { schema: { name: string }; rows: unknown[] } } }[];
    }; // as-ok: what is read here
    return doc.content
      .filter((n) => n.type === "database")
      .map((n) => [n.attrs?.data?.schema.name, n.attrs?.data?.rows.length]);
  });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
});

test("EC-DBX-77 a plain editor has databases: picked, named, filled, undone and redone", async ({
  page,
}) => {
  const asked = requests(page);
  await open(page);
  await search(page, "Board");
  await page.waitForTimeout(400);
  expect(asked, "its code before anybody wants a database").toEqual([]);
  await page.keyboard.press("Enter");
  await page.keyboard.type("Plans"); // at once: the block is there, its code may not be
  await expect(block(page).getByRole("textbox")).toHaveValue("Plans");
  await page.keyboard.press("Enter");
  await expect(block(page).locator(".satrain-db-column")).not.toHaveCount(0);
  await block(page).locator(".satrain-db-new").click();
  await page.keyboard.type("First");
  await page.keyboard.press("Enter");
  await expect.poll(() => stored(page)).toEqual([["Plans", 1]]);

  await text(page).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(block(page)).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(() => stored(page)).toEqual([["Plans", 1]]);
  await expect(block(page).getByText("First")).toBeVisible();
});

test("EC-DBX-77 at the end of an empty page the name is still the name, not a line under the block", async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() =>
    window.__satrain?.["doc"]?.setContent({ type: "doc", content: [{ type: "paragraph" }] }),
  );
  await text(page).click();
  await page.keyboard.type("/board");
  await expect(page.getByRole("option", { name: "Board", exact: true })).toBeVisible();
  await page.keyboard.press("Enter");
  await page.keyboard.type("Plans");
  await expect(block(page).getByRole("textbox")).toHaveValue("Plans");
  await expect(text(page)).toHaveText("");
});

test("EC-DBX-77 without a network the block says so, and later fills itself with the name typed meanwhile", async ({
  page,
  context,
}) => {
  await open(page);
  await context.setOffline(true);
  await pick(page, "Gallery");
  const again = block(page).getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible();
  await page.route(/packages\/database\/src\/index/, async (route) => {
    await new Promise((done) => setTimeout(done, 600));
    await route.continue();
  });
  await context.setOffline(false);
  await expect(again).toHaveCount(0);
  await page.keyboard.type("Shelf");
  await expect(block(page)).toHaveCount(1); // not one letter took the place of the block
  await expect(block(page).getByRole("textbox")).toHaveValue("Shelf");
});

test("EC-DBX-77 code that cannot be had on this page says so, with no button that does nothing", async ({
  page,
}) => {
  await open(page);
  await page.route(/packages\/database\/src\/index/, (route) => route.fulfill({ status: 503 }));
  await pick(page, "Board");
  await expect(block(page).getByText("Reload the page to see this block")).toBeVisible();
  await expect(block(page).getByRole("button")).toHaveCount(0);
});

test("EC-DBX-77 a stored document opens with its databases", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    window.__satrain?.["doc"]?.setContent({
      type: "doc",
      content: [
        {
          type: "database",
          attrs: {
            databaseId: "kept",
            data: {
              schema: {
                name: "Kept",
                fields: [{ id: "n", name: "Name", type: "text", primary: true }],
                views: [{ id: "v", name: "All", type: "table", visibleFields: ["n"] }],
              },
              rows: [{ id: "r", values: { n: "A row" }, createdAt: 0, updatedAt: 0, order: 1 }],
            },
          },
        },
        { type: "paragraph", content: [{ type: "text", text: "After" }] },
      ],
    });
  });
  await expect(block(page).getByText("A row")).toBeVisible();
  await expect(text(page)).toHaveText("After");
});

test("EC-DBX-77 a page with its own <DatabaseBlocks> keeps it: one way to make a database, one set of views", async ({
  page,
}) => {
  await page.goto("/database.html?diagnostics");
  await expect(page.locator(".satrain-db")).toHaveCount(1);
  await page.locator(".satrain-prose > p").last().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/board");
  await expect(page.getByRole("option", { name: "Board", exact: true })).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page.locator(".satrain-db")).toHaveCount(2);
  // In the store of the page, not in the document.
  const made = await page.evaluate(() => {
    const doc = window.__satrain?.["db"]?.getJSON() as unknown as {
      content: { type: string; attrs?: { databaseId: string; data: unknown } }[];
    }; // as-ok: what is read here
    return doc.content.filter((n) => n.type === "database").map((n) => n.attrs);
  });
  expect(made).toHaveLength(2);
  for (const attrs of made) {
    expect(attrs?.data ?? null).toBeNull();
    expect(attrs?.databaseId).not.toMatch(/^new\./);
  }
});
