import { test as base } from "@playwright/test";

/**
 * Playwright's `test`, for the files that paste by hand or hold a part of the code back. Two things are different in
 * Firefox, and neither has to do with the editor:
 *  - a `ClipboardEvent` made by a script comes without the data it was given;
 *  - the page is not "loaded" while an `import()` is on its way, so a part that is held back would hold back `goto`.
 */
export const test = base.extend({
  page: async ({ page, browserName }, use) => {
    if (browserName === "firefox") {
      await page.addInitScript(() => {
        const Real = window.ClipboardEvent;
        window.ClipboardEvent = class extends Real {
          constructor(type: string, init?: ClipboardEventInit) {
            super(type, init);
            if (init?.clipboardData)
              Object.defineProperty(this, "clipboardData", { value: init.clipboardData });
          }
        };
      });
      const goto = page.goto.bind(page);
      page.goto = (url, options) => goto(url, { waitUntil: "domcontentloaded", ...options });
    }
    await use(page);
  },
});
