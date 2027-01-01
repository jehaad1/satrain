import { expect, type Page, test } from "@playwright/test";
import { settled } from "./helpers.ts";

/** Everything on a page of many kinds is selected: what the page and the bar over it look like. */

const prose = (page: Page) => page.locator(".ProseMirror").first();

async function selectAll(page: Page, address: string): Promise<void> {
  await page.goto(address);
  await prose(page).locator("p").first().click();
  await expect
    .poll(async () => {
      await page.keyboard.press("ControlOrMeta+a");
      return prose(page).evaluate(
        (el) => String(getSelection()).length > (el.textContent?.length ?? 0) / 2,
      );
    })
    .toBe(true);
  await settled(page);
}

test("EC-SEL-53 · a title, lists, a table and code together have no one name", async ({ page }) => {
  await selectAll(page, "/look.html");
  const kind = page.locator(".satrain-bubble .satrain-toolbar-kind");
  await expect(kind).toHaveText("Turn into");
  await kind.click();
  await expect(page.getByRole("menuitemradio", { name: "Text", exact: true })).toBeVisible();
  await expect(page.locator('[role="menuitemradio"][aria-checked="true"]')).toHaveCount(0);
  const items = prose(page).locator("li[data-id]");
  const count = await items.count();
  await page.getByRole("menuitemradio", { name: "Quote", exact: true }).click();
  await expect(prose(page).locator(":scope > blockquote")).toHaveCount(1);
  await expect(prose(page).locator(":scope > *")).toHaveCount(1);
  await expect(items).toHaveCount(count);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(prose(page).locator(":scope > h1")).toHaveCount(1);
});

for (const address of ["/look.html", "/look.html?lang=ar"])
  test(`EC-SEL-54 · only the words of a long selection are tinted (${address})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 2600 });
    await selectAll(page, address);
    // Between the end of the words and the end of the line, and between two blocks. Cells and code are filled evenly.
    const places = await prose(page).evaluate((el) =>
      [...el.querySelectorAll("h1, h2, h3, li > p, blockquote > p, nav a, :scope > p")].flatMap(
        (line) => {
          const range = document.createRange();
          range.selectNodeContents(line);
          const words = [...range.getClientRects()].at(-1);
          const box = line.getBoundingClientRect();
          if (!words || box.width - words.width < 60) return [];
          const rtl = getComputedStyle(line).direction === "rtl";
          return [{ x: rtl ? box.left + 20 : box.right - 20, y: words.top + words.height / 2 }];
        },
      ),
    );
    expect(places.length).toBeGreaterThan(10);
    // Without `caret`, the camera writes a style on every part of the page, and Safari drops the tint of what is drawn anew.
    const shot = (await page.screenshot({ caret: "initial" })).toString("base64");
    const tinted = await page.evaluate(
      async ({ shot, places }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${shot}`;
        await image.decode();
        const canvas = Object.assign(document.createElement("canvas"), {
          width: image.width,
          height: image.height,
        });
        const ink = canvas.getContext("2d");
        ink?.drawImage(image, 0, 0);
        const scale = image.width / innerWidth;
        return places.filter(({ x, y }) => {
          const [r = 0, , b = 0] = ink?.getImageData(x * scale, y * scale, 1, 1).data ?? [];
          return b - r > 15;
        });
      },
      { shot, places },
    );
    expect(tinted).toEqual([]);
  });
