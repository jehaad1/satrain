import { expect, type Locator, test } from "@playwright/test";

/** Whether the first letter of what an element says is in sight, inside every box that cuts it off. */
const startsInSight = (l: Locator): Promise<boolean> =>
  l.evaluate((el) => {
    const text = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
    if (!text) return false;
    const range = el.ownerDocument.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 1);
    const at = range.getBoundingClientRect();
    for (let box: Element | null = el; box; box = box.parentElement) {
      const cut = box.getBoundingClientRect();
      if (getComputedStyle(box).overflowX === "visible") continue;
      if (at.left < cut.left - 1 || at.right > cut.right + 1) return false;
      if (box.classList.contains("satrain-db-td")) break;
    }
    return true;
  });

const LONG = {
  en: "The whole plan for the spring release with every date and every name in it",
  ar: "خطة إصدار الربيع كاملة مع كل موعد وكل اسم وكل ما يجب أن يكون جاهزا قبلها",
};

for (const page_ of ["en", "ar"] as const)
  for (const name of ["en", "ar"] as const)
    test(`EC-DBX-110 a long name of a linked row is cut at its end, not at its beginning (${name} name in an ${page_} page)`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1200, height: 1100 });
      await page.goto(`/database.html?view=table&relations${page_ === "ar" ? "&rtl" : ""}`);
      await page.locator('[data-cell="0:0"]').first().dblclick();
      await page.keyboard.insertText(LONG[name]);
      await page.keyboard.press("Enter");
      const linked = page.locator(".satrain-db-td .satrain-db-chip--row").first();
      await expect(linked).toHaveText(LONG[name]);
      expect(await startsInSight(linked)).toBe(true);
      // The same name among the choices of the cell.
      await linked.dblclick();
      const choice = page.getByRole("option", { name: LONG[name] }).locator(".satrain-db-chip");
      await expect(choice).toBeVisible();
      expect(await startsInSight(choice)).toBe(true);
    });

for (const [view, line] of [
  ["list", ".satrain-db-list__props"],
  ["board", ".satrain-db-card__props"],
  ["table", ".satrain-db-body .satrain-db-row"],
] as const) {
  test(`EC-DBX-114 an option, a day and a number of one row stand on one line (${view})`, async ({
    page,
  }) => {
    for (const width of [390, 1200]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/database.html?view=${view}`);
      await expect(page.locator(line).first()).toBeVisible();
      /** How far apart the feet of the words of a row are, at most, where they are meant to be beside each other. */
      const apart = await page.locator(line).evaluateAll((rows) => {
        let most = 0;
        for (const row of rows) {
          const feet: number[] = [];
          const words = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
          while (words.nextNode()) {
            const range = document.createRange();
            range.selectNodeContents(words.currentNode);
            const { bottom, height } = range.getBoundingClientRect();
            if (
              height > 0 &&
              words.currentNode.parentElement?.closest(
                ".satrain-db-chip, [data-type=date], .satrain-db-list__prop, .satrain-db-card__prop",
              )
            )
              feet.push(bottom);
          }
          for (const a of feet)
            for (const b of feet) if (Math.abs(a - b) < 8) most = Math.max(most, Math.abs(a - b));
        }
        return most;
      });
      expect(apart, `${width}`).toBeLessThan(0.6);
    }
  });
}
