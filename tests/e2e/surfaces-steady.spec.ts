import { expect, type Page, test } from "@playwright/test";

/** What a surface promises after its first look: rows that keep their place, fields and rows large enough to use. */

/** The buttons of the fixed toolbar that are in sight: their names and where they begin. */
const row = (page: Page) =>
  page
    .locator(".satrain-toolbar")
    .first()
    .evaluate((bar) =>
      [...bar.children]
        .filter((el) => !el.hasAttribute("data-overflow"))
        .map((el) => Math.round(el.getBoundingClientRect().left)),
    );

test("EC-TLB-05 the toolbar shows the same buttons in the same places in a heading and in text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ai.html");
  await expect(page.locator(".satrain-toolbar span.satrain-btn")).toHaveCount(0);
  await page.locator(".satrain-prose p").first().click();
  await expect(page.locator(".satrain-toolbar-kind").first()).toHaveText("Text");
  const text = await row(page);
  await page.locator(".satrain-prose h1").click();
  await expect(page.locator(".satrain-toolbar-kind").first()).toHaveText("Heading 1");
  expect(await row(page)).toEqual(text);
  await page.locator(".satrain-prose p").first().click();
  await expect(page.locator(".satrain-toolbar-kind").first()).toHaveText("Text");
  // Before, each change measured the space left beside "more" as its width, and one more button was lost.
  expect(await row(page)).toEqual(text);
});

for (const locale of ["en", "ar"])
  test(`EC-TLB-06 on a page the toolbar begins where the words begin (${locale})`, async ({
    page,
  }) => {
    for (const width of [1200, 820]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`/ai.html?locale=${locale}`);
      const words = await page.locator(".satrain-prose h1").boundingBox();
      const sign = await page.locator(".satrain-toolbar .satrain-icon").first().boundingBox();
      if (!words || !sign) throw new Error("no box");
      const off =
        locale === "ar" ? words.x + words.width - (sign.x + sign.width) : sign.x - words.x;
      expect(Math.abs(off)).toBeLessThanOrEqual(3);
      // On a wide page the free room behind the words is used before anything goes into "more".
      if (width === 1200) await expect(page.locator(".satrain-toolbar-more")).toBeHidden();
    }
  });

test("EC-AI-08 the panel of the agent stands whole below the toolbar of an editor that fills the window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/ai.html");
  await page.locator(".satrain-prose p").first().click();
  await page.keyboard.press("ControlOrMeta+Shift+j");
  await expect(page.getByRole("textbox", { name: "Goal for the agent" })).toBeFocused();
  const panel = page.locator(".satrain-popover[data-ready]");
  const box = await panel.boundingBox();
  const bar = await page.locator(".satrain-toolbar").first().boundingBox();
  if (!box || !bar) throw new Error("no box");
  expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height);
  expect(box.y + box.height).toBeLessThanOrEqual(792);
  expect(await panel.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
  await expect(panel.getByRole("button", { name: "Start" })).toBeInViewport({ ratio: 1 });
  // The same air on both sides of the field.
  const field = await panel.locator(".satrain-ai-field").boundingBox();
  const start = (field?.x ?? 0) - box.x;
  const end = box.x + box.width - (field?.x ?? 0) - (field?.width ?? 0);
  expect(Math.abs(start - end)).toBeLessThanOrEqual(1);
});

test("EC-SAV-04 the line below the page keeps its height and its edge when it offers to try again", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/collab.html");
  const lines = page.locator(".satrain-status");
  await expect(lines).toHaveCount(2);
  await expect(lines.last()).toContainText("Saved");
  const saved = await lines.last().locator(".satrain-sync").boundingBox();
  await page.getByRole("switch").click();
  await page.locator('[data-client="bob"] .satrain-prose p').first().click();
  await page.keyboard.type("x");
  const again = lines.last().getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible();
  const [quiet, loud] = [await lines.first().boundingBox(), await lines.last().boundingBox()];
  expect(loud?.height).toBe(quiet?.height);
  // Its words end where "Saved" ended.
  const edge = await again.evaluate((el) => {
    const words = document.createRange();
    words.selectNodeContents(el);
    return words.getBoundingClientRect().right;
  });
  expect(Math.abs(edge - (saved?.x ?? 0) - (saved?.width ?? 0))).toBeLessThanOrEqual(1);
});

test("EC-AI-06 the field of the agent is one line that grows: neither the example nor what is written is cut", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/ai.html");
  await page.locator(".satrain-prose p").first().click();
  await page.keyboard.press("ControlOrMeta+Shift+j");
  const goal = page.getByRole("textbox", { name: "Goal for the agent" });
  await expect(goal).toBeFocused();
  const cut = () => goal.evaluate((el) => el.scrollHeight - el.clientHeight);
  expect(await cut()).toBeLessThanOrEqual(0);
  const before = (await goal.boundingBox())?.height ?? 0;
  await goal.fill(
    "Turn the notes of this page into a table with an owner and a day for each of them. ".repeat(3),
  );
  expect((await goal.boundingBox())?.height ?? 0).toBeGreaterThan(before * 2);
  expect(await cut()).toBeLessThanOrEqual(0);
});

test("EC-DB-03 the choices of a cell fill the sheet of a phone, each a full row; the block has no tint under a panel of its own", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/database.html");
  const cell = page.locator("[data-cell='1:1']");
  await cell.click();
  const picker = page.locator(".satrain-db-picker");
  if (!(await picker.isVisible())) await page.keyboard.press("Enter");
  await expect(picker).toBeVisible();
  const heights = await picker
    .getByRole("option")
    .evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().height)));
  expect(new Set(heights).size).toBe(1);
  expect(heights[0]).toBeGreaterThanOrEqual(32);
  await expect(page.locator(".satrain-database")).toHaveCSS("box-shadow", "none");
});

test("EC-MED-38 the findings in the status bar lead to what they are about", async ({ page }) => {
  await page.goto("/compliance.html");
  const issue = page.getByRole("button", { name: "1 accessibility issue" });
  await expect(issue).toBeVisible();
  await issue.click();
  await expect(page.getByRole("textbox", { name: "Alternative text" })).toBeFocused();
  await page.keyboard.type("A cat");
  await page.keyboard.press("Enter");
  await expect(issue).toHaveCount(0);
});

test("the letter of a person who is not in the text now is as easy to read as the others", async ({
  page,
}) => {
  await page.goto("/collab.html");
  const face = page.locator(".satrain-people__face[data-away]").first();
  await expect(face).toBeVisible();
  await expect(face).toHaveCSS("opacity", "1");
});

for (const width of [390, 1280])
  test(`EC-MED-52 the page ends with its status row, also with a finding in it (${width} px)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/compliance.html");
    const chip = page.getByRole("button", { name: "1 accessibility issue" });
    await expect(chip).toBeVisible();
    // The area to press is larger than the words, and nothing of it hangs out of the page.
    expect(
      await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
    ).toBe(0);
    const box = await chip.boundingBox();
    if (!box) throw new Error("no chip");
    await page.mouse.click(box.x + box.width / 2, box.y - 3);
    await expect(page.getByRole("textbox", { name: "Alternative text" })).toBeFocused();
  });
