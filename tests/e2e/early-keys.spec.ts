import { expect, type Page } from "@playwright/test";
import { caretAtEnd } from "./helpers.ts";
import { test } from "./test.ts";

/** One part's code stays away until `release()`; `null` afterwards = it never comes. */
async function hold(page: Page, part: RegExp, ms: number | null): Promise<void> {
  await page.route(part, async (route) => {
    if (ms === null) return route.abort();
    await new Promise((done) => setTimeout(done, ms));
    return route.continue();
  });
}
async function newLine(page: Page): Promise<void> {
  const prose = page.locator(".satrain-prose[contenteditable=true]").first();
  await caretAtEnd(prose.locator("> p").first()); // not a key: it goes to the end of the line, and there may be two
  await page.keyboard.press("Enter");
}
const prose = (page: Page) => page.locator(".satrain-prose[contenteditable=true]").first();
/** The document's own text: a formula is drawn late and has words of its own on the page. */
const words = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => window.__satrain?.["doc"]?.getText());
const LATE = 900;

test.describe("EC-OVL-13 keys that come before the part they are for", () => {
  test("the slash menu: search, Enter and the title behind it", async ({ page }) => {
    await hold(page, /blocks\/slash-menu\.tsx/, LATE);
    await page.goto("/");
    await newLine(page);
    await page.keyboard.type("/head");
    await page.keyboard.press("Enter");
    await page.keyboard.type("Typed at once");
    await expect(prose(page).locator("h1", { hasText: /^Typed at once$/ })).toBeVisible();
    await expect(prose(page).getByText("/head")).toHaveCount(0);
  });

  test("the slash menu: arrows choose, and later keys keep their order", async ({ page }) => {
    await hold(page, /blocks\/slash-menu\.tsx/, LATE);
    await page.goto("/");
    await newLine(page);
    await page.keyboard.type("/heading");
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.keyboard.type("abc", { delay: 200 });
    await page.keyboard.type("defghijkl", { delay: 60 });
    await expect(prose(page).locator("h2", { hasText: /^abcdefghijkl$/ })).toBeVisible();
  });

  test("the command palette: its shortcut and the search behind it", async ({ page }) => {
    await hold(page, /commands\/command-palette\.tsx/, LATE);
    await page.goto("/");
    await prose(page).locator("> p").first().click();
    const before = await words(page);
    await page.keyboard.press("ControlOrMeta+Alt+k");
    await page.keyboard.type("bold");
    const search = page.getByRole("dialog").getByRole("combobox");
    await expect(search).toHaveValue("bold");
    expect(await words(page)).toBe(before);
  });

  test("the shortcuts, pressed as soon as there is a caret", async ({ page }) => {
    await hold(page, /commands\/shortcuts-dialog\.tsx/, LATE);
    await page.goto("/");
    await prose(page).locator("> p").first().click();
    await page.keyboard.press("ControlOrMeta+Alt+h");
    await page.keyboard.type("undo");
    await expect(page.getByRole("dialog").getByRole("searchbox")).toHaveValue("undo");
  });

  test("find: the words are searched and not written", async ({ page }) => {
    await hold(page, /find\/find-bar\.tsx/, LATE);
    await page.goto("/");
    await prose(page).locator("> p").first().click();
    const before = await words(page);
    await page.keyboard.press("ControlOrMeta+f");
    await page.keyboard.type("editor");
    await expect(page.locator(".satrain-find input").first()).toHaveValue("editor");
    expect(await words(page)).toBe(before);
  });

  test("a link: the address goes into the field, Enter sets it", async ({ page }) => {
    await hold(page, /ui\/link-popover\.tsx/, LATE);
    await page.goto("/");
    await prose(page)
      .locator("> p")
      .first()
      .dblclick({ position: { x: 20, y: 10 } });
    const word = await page.evaluate(() => window.getSelection()?.toString().trim() ?? "");
    await page.keyboard.press("ControlOrMeta+k");
    await page.keyboard.type("https://example.com/a");
    await page.keyboard.press("Enter");
    await expect(prose(page).locator('a[href="https://example.com/a"]')).toHaveText(word);
  });

  test("a column border: a pointer resting on it, and Alt+arrow", async ({ page }) => {
    await hold(page, /geometry\/table-resize-host\.tsx/, LATE);
    await page.goto("/?table");
    const cell = prose(page).locator("table").first().locator("th,td").first();
    const wide = async () => (await cell.boundingBox())?.width ?? 0;
    await cell.click();
    const start = await wide();
    await page.keyboard.press("Alt+ArrowRight");
    const box = await cell.boundingBox();
    await page.mouse.move((box?.x ?? 0) + start - 1, (box?.y ?? 0) + 10);
    await expect(prose(page)).not.toHaveAttribute("data-col-resize", "");
    await expect.poll(wide).toBeGreaterThan(start + 6);
    await expect(prose(page)).toHaveAttribute("data-col-resize", "");
  });

  test("no part ever comes: the editor stays and keeps every letter", async ({ page }) => {
    await hold(
      page,
      /\/(slash-menu|block-menu|block-handle|command-palette|shortcuts-dialog|bubble-toolbar|find-bar|table-grips|media-controls|url-tools)\.tsx/,
      null,
    );
    await page.goto("/");
    await newLine(page);
    await page.keyboard.type("first line");
    await page.keyboard.press("ControlOrMeta+Alt+k");
    await page.keyboard.press("Enter");
    await page.keyboard.type("second line");
    await expect(prose(page).locator("p", { hasText: /^first line$/ })).toBeVisible();
    await expect(prose(page).locator("p", { hasText: /^second line$/ })).toBeVisible();
  });

  test("a part that never comes: nothing that was typed is lost", async ({ page }) => {
    await hold(page, /blocks\/slash-menu\.tsx/, null);
    await page.goto("/");
    await newLine(page);
    await page.keyboard.type("/head");
    await page.keyboard.press("Enter");
    await page.keyboard.type("next line");
    await expect(prose(page).locator("p", { hasText: /^\/head$/ })).toBeVisible();
    await expect(prose(page).locator("p", { hasText: /^next line$/ })).toBeVisible();
  });
});

// The part comes while its words are being typed: not one of them may fall between the wait and its field, where it
// would replace the selected words of the text.
const LETTERS = "abcdefghijklmnopqrstuvwxyz";
for (const [name, chord, field] of [
  ["link", "ControlOrMeta+k", ".satrain-popover input"],
  ["find", "ControlOrMeta+f", ".satrain-find input"],
  ["palette", "ControlOrMeta+Alt+k", "[role=dialog] input"],
  ["shortcuts", "ControlOrMeta+Alt+h", "[role=dialog] input"],
] as const)
  for (const pace of [0, 8, 25])
    test(`EC-OVL-13 ${name}: typed through its arrival, ${pace} ms apart`, async ({
      page,
      browserName,
    }) => {
      await page.goto("/");
      await prose(page)
        .locator("> p")
        .first()
        .dblclick({ position: { x: 20, y: 10 } });
      const before = await words(page);
      if (browserName === "chromium") {
        const cdp = await page.context().newCDPSession(page);
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 6 });
      }
      await page.keyboard.press(chord);
      await page.keyboard.type(LETTERS, { delay: pace });
      await expect(page.locator(field).first()).toHaveValue(new RegExp(`${LETTERS}$`));
      expect(await words(page)).toBe(before);
    });
