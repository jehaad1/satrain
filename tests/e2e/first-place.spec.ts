import { expect, type Page } from "@playwright/test";
import { caretAtEnd } from "./helpers.ts";
import { test } from "./test.ts";

/** The library that places overlays, held back until `release()`; `null` = it never comes. */
async function holdLibrary(page: Page, slow: boolean): Promise<() => void> {
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(/floating-lib/, async (route) => {
    if (!slow) return route.abort();
    await gate;
    return route.continue();
  });
  return release;
}

const boxOf = async (page: Page, selector: string) => {
  const menu = page.locator(selector).last();
  await expect(menu).toHaveAttribute("data-ready", "");
  // Its entry animation moves and scales it: measure the place, not the frame.
  await menu.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  return menu.boundingBox();
};

/** Not the handle of a block: it stands beside its line the same way. */
const FLOAT = "[data-placement]:not(.satrain-handle)";

for (const lang of ["en", "ar"] as const)
  for (const where of ["top", "bottom"] as const)
    test(`EC-OVL-12 the slash menu shows without its placing library and does not move when it comes (${lang}, ${where})`, async ({
      page,
    }) => {
      const release = await holdLibrary(page, true);
      await page.setViewportSize({ width: 1000, height: 700 });
      await page.goto(lang === "ar" ? "/?lang=ar" : "/");
      const prose = page.locator(".satrain-prose[contenteditable=true]").first();
      const paragraphs = prose.locator("> p");
      await caretAtEnd(paragraphs.first()); // not the End key: on a Mac it scrolls the page
      await page.keyboard.press("Enter");
      if (where === "bottom")
        await page.evaluate(() => {
          const y = window.getSelection()?.getRangeAt(0).startContainer.parentElement;
          window.scrollBy(0, (y?.getBoundingClientRect().top ?? 0) - window.innerHeight + 90);
        });
      await page.keyboard.type("/");
      const before = await boxOf(page, FLOAT);
      expect(before).not.toBeNull();
      expect(before?.y ?? -1).toBeGreaterThanOrEqual(0);
      expect((before?.y ?? 0) + (before?.height ?? 0)).toBeLessThanOrEqual(700);
      const arrived = page.waitForResponse(/floating-lib/);
      release();
      await arrived;
      await page.waitForTimeout(300);
      const after = await boxOf(page, FLOAT);
      expect(Math.abs((after?.x ?? 0) - (before?.x ?? 0))).toBeLessThanOrEqual(1);
      expect(Math.abs((after?.y ?? 0) - (before?.y ?? 0))).toBeLessThanOrEqual(1);
      expect(Math.abs((after?.height ?? 0) - (before?.height ?? 0))).toBeLessThanOrEqual(1);
    });

test("EC-OVL-12 with the library blocked, menus still open in sight and follow the page", async ({
  page,
}) => {
  await holdLibrary(page, false);
  await page.setViewportSize({ width: 1000, height: 420 });
  await page.goto("/");
  const prose = page.locator(".satrain-prose[contenteditable=true]").first();
  await prose.locator("> p").first().dblclick();
  await page.keyboard.press("ControlOrMeta+k");
  const popover = await boxOf(page, ".satrain-popover");
  const top = await page.evaluate(() => {
    window.scrollBy(0, 60);
    return window.scrollY;
  });
  expect(top).toBeGreaterThan(40);
  expect(popover).not.toBeNull();
  // Beside the word again, above or below it.
  await expect
    .poll(async () => {
      const box = await page.locator(".satrain-popover").boundingBox();
      // The word, not its paragraph: that may have two lines.
      const word = await page.evaluate(() => {
        const view = window.__satrain?.["doc"]?.tiptap.view;
        return view?.coordsAtPos(view.state.selection.from) ?? null;
      });
      if (!box || !word) return Number.POSITIVE_INFINITY;
      return Math.min(Math.abs(box.y - word.bottom), Math.abs(word.top - box.y - box.height));
    })
    .toBeLessThan(14);
});
