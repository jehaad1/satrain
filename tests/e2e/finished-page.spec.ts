import { expect, type Locator, type Page, test } from "@playwright/test";
import { caretAtEnd, settled } from "./helpers.ts";

/** What makes a page out of an editor with its options set: the parts stand where a finished app has them. */
const prose = (page: Page): Locator => page.locator(".satrain-prose[contenteditable=true]").first();
const box = async (one: Locator) => {
  const b = await one.boundingBox();
  if (!b) throw new Error("not on the page");
  return { ...b, right: b.x + b.width, bottom: b.y + b.height };
};
const caretBox = (page: Page) =>
  page.evaluate(() => {
    const range = getSelection()?.getRangeAt(0).getBoundingClientRect();
    return range ? { top: range.top, bottom: range.bottom } : { top: 0, bottom: 0 };
  });

test("EC-BHV-39 the toolbar and the counts stay in sight in a long page, and the caret keeps clear of both", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 600 });
  await page.goto("/export.html");
  await expect(prose(page)).toBeVisible();
  await page.evaluate(() => {
    const line = { type: "paragraph", content: [{ type: "text", text: "One more line." }] };
    window.__satrain?.["doc"]?.setContent({
      type: "doc",
      content: Array.from({ length: 60 }, () => line),
    });
  });
  const toolbar = page.locator(".satrain-editor > .satrain-toolbar");
  const counts = page.locator(".satrain-status");
  await expect(toolbar).toBeVisible(); // its code comes after the page
  await expect(counts).toContainText("180 words"); // an empty line of the same height holds its place before
  await prose(page).locator("p").first().click();
  for (const key of ["ArrowDown", "ArrowUp"])
    for (let i = 0; i < 45; i++) {
      await page.keyboard.press(key);
      if (i % 5 !== 4) continue;
      // The selection arrives a moment after the key.
      await expect
        .poll(
          async () => {
            const caret = await caretBox(page);
            const [above, below] = [await box(toolbar), await box(counts)];
            return caret.top >= above.bottom - 1 && caret.bottom <= below.y + 1;
          },
          { message: `${key} ${i}` },
        )
        .toBe(true);
    }
  await page.mouse.move(500, 300);
  await page.mouse.wheel(0, 600);
  await expect.poll(async () => (await box(toolbar)).y).toBe(0);
  expect((await box(counts)).bottom).toBeCloseTo(600, 0);
  // In line with the words, both of them.
  const words = await box(prose(page).locator("p").nth(30));
  expect(Math.abs((await box(counts.locator("> *").first())).x - words.x)).toBeLessThanOrEqual(1);
});

/** The last line without the pale words with which the assistant offers to go on. */
const written = (page: Page): Promise<string> =>
  prose(page)
    .locator("p")
    .last()
    .evaluate((line) => {
      const copy = line.cloneNode(true) as Element;
      for (const ghost of copy.querySelectorAll(".satrain-ghost")) ghost.remove();
      return copy.textContent ?? "";
    });

test("EC-BHV-40 a press far below the last line writes at the end of the text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto("/ai.html");
  const last = prose(page).locator("p").last();
  const words = await box(last);
  await page.mouse.click(words.x + 200, 820);
  await page.keyboard.type(" and nowhere else");
  await expect.poll(() => written(page)).toMatch(/pocket and nowhere else$/);
});

test("EC-BHV-40 keys right behind the press are not lost while its code is still on the way", async ({
  page,
}) => {
  await page.route(/geometry\/rubber-band\.ts/, async (route) => {
    await new Promise((done) => setTimeout(done, 900));
    await route.continue();
  });
  await page.setViewportSize({ width: 1000, height: 900 });
  await page.goto("/ai.html");
  const last = prose(page).locator("p").last();
  const words = await box(last);
  await page.mouse.click(words.x + 200, 820);
  await page.keyboard.type(" and", { delay: 20 });
  await page.waitForTimeout(1200); // the code is here, and the press is played again
  await page.keyboard.type(" nowhere else");
  await expect.poll(() => written(page)).toMatch(/pocket and nowhere else$/);
});

for (const query of ["", "?locale=ar"])
  test(`EC-CMT-35 the comments stand beside the words, stay in sight, and wait behind their button in a narrow page ${query}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 700 });
    await page.goto(`/rooms.html${query}`);
    const panel = page.locator(".satrain-editor > .satrain-comments");
    await expect(panel.locator(".satrain-thread")).toHaveCount(2);
    await expect(panel).toBeVisible();
    const button = page.locator(".satrain-comments-button");
    await expect(button).toHaveCount(0);
    const [list, text] = [await box(panel), await box(prose(page))];
    if (query) expect(list.right).toBeLessThanOrEqual(text.x);
    else expect(list.x).toBeGreaterThanOrEqual(text.right);
    expect(list.y).toBeLessThanOrEqual(text.y + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1200);

    await page.setViewportSize({ width: 900, height: 700 });
    await expect(panel).toBeHidden();
    await expect(button).toBeVisible();
    await button.click();
    await expect(page.locator(".satrain-comments-pop .satrain-thread")).toHaveCount(2);
    await page.keyboard.press("Escape");
    // Room again: the panel is back, the button is not needed.
    await page.setViewportSize({ width: 1200, height: 700 });
    await expect(panel).toBeVisible();
    await expect(button).toHaveCount(0);
  });

for (const query of ["", "&locale=ar"])
  test(`EC-CMT-35 on a phone the number of comments stands above the first line, which never moves ${query}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 700 });
    await page.goto(`/mobile.html?comments&dock=0${query}`);
    const title = prose(page).locator("h1");
    await expect(title).toBeVisible();
    const before = (await box(title)).y;
    const button = page.locator(".satrain-comments-button");
    await expect(button).toBeVisible();
    const [over, first] = [await box(button), await box(title)];
    expect(over.bottom).toBeLessThanOrEqual(first.y);
    expect(first.y).toBe(before);
    await page.screenshot({ path: test.info().outputPath("count.png") });
  });

test("EC-CMT-36 a press on a comment shows its words and brings no toolbar", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 700 });
  await page.goto("/rooms.html");
  const threads = page.locator(".satrain-editor > .satrain-comments .satrain-thread");
  await expect(threads).toHaveCount(2);
  await settled(page);
  await threads.last().click();
  await expect(prose(page).locator(".satrain-comment").last()).toHaveAttribute("data-active", "");
  await page.waitForTimeout(500); // longer than the toolbar over a selection waits
  await expect(page.locator(".satrain-bubble")).toHaveCount(0);
  expect(await page.evaluate(() => getSelection()?.isCollapsed)).toBe(true);
});

test("EC-VER-07 the history stands beside the words, and is a sheet with one scroller on a phone", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/versions.html");
  const rows = page.locator(".satrain-versions__item");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText(/(Today|Yesterday), \d{1,2}:\d{2} [AP]M/);
  const text = await box(prose(page));
  expect((await box(rows.first())).x).toBeGreaterThanOrEqual(text.right);

  await page.setViewportSize({ width: 390, height: 800 });
  const button = page.locator(".satrain-history-button");
  await expect(button).toBeVisible();
  await expect(rows).toHaveCount(0);
  await button.click();
  await expect(rows).toHaveCount(3);
  await rows.last().click();
  await expect(page.locator(".satrain-diff__row").first()).toBeVisible();
  await settled(page);
  // Every row keeps its height, and only the sheet scrolls.
  const squeezed = await page
    .locator(".satrain-versions-pop")
    .evaluate((sheet) =>
      [...sheet.querySelectorAll(".satrain-versions__list, .satrain-diff")].map(
        (list) => list.scrollHeight - list.clientHeight,
      ),
    );
  expect(squeezed).toEqual([0, 0]);
  await page.keyboard.press("Escape");
  await expect(rows).toHaveCount(0);
  await expect(button).toBeFocused();
});

test("EC-CHT-22 the message box is one line with a send button, and asks in the language of the editor", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 800 });
  for (const [query, asks] of [
    ["", "Write a message…"],
    ["?locale=ar", "اكتب رسالة…"],
  ] as const) {
    await page.goto(`/chat.html${query}`);
    const chat = page.locator(".satrain-chat").first();
    await expect(chat.locator("[data-placeholder]").first()).toHaveAttribute(
      "data-placeholder",
      asks,
    );
    const before = await box(chat);
    expect(before.height).toBeLessThanOrEqual(56);
    await prose(page).click();
    await page.keyboard.type("words ".repeat(20));
    const after = await box(chat);
    // It grows upward: its foot stays where it was.
    expect(after.height).toBeGreaterThan(before.height);
    expect(Math.abs(after.bottom - before.bottom)).toBeLessThanOrEqual(1);
  }
});

test("EC-AIX-28 the assistant brings its button to the toolbar of the editor, once, and its menu turns the suggestions off", async ({
  page,
}) => {
  await page.goto("/ai.html");
  const button = page.locator(".satrain-editor > .satrain-toolbar .satrain-ai-button");
  await expect(button).toHaveCount(1);
  await caretAtEnd(prose(page).locator("p").last());
  await button.click();
  const row = page.getByRole("option", { name: "AI suggestions" });
  await expect(row).toHaveAttribute("aria-checked", "true");
  await row.click();
  await button.click();
  await expect(row).toHaveAttribute("aria-checked", "false");
});
