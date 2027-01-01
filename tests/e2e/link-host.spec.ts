import { expect, test } from "@playwright/test";
import { docSurface, openIn, pick, settled } from "./helpers.ts";

test("EC-LNK-03 the link popover decodes punycode hosts and warns about mixed-alphabet look-alikes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/");
  await docSurface(page)
    .getByText("selection toolbar")
    .dblclick({ position: { x: 6, y: 8 } });
  await page.keyboard.press("ControlOrMeta+k");
  const field = page.getByLabel("Link address").or(page.locator("input[type=url]")).first();
  await field.fill("https://xn--bcher-kva.example/");
  await expect(page.locator(".satrain-field-hint")).toContainText("bücher.example");
  await expect(page.locator(".satrain-chip[data-tone=warning]")).toHaveCount(0);
  await field.fill("https://аpple.com/login"); // Cyrillic а
  await expect(page.locator(".satrain-chip[data-tone=warning]")).toBeVisible();
  await settled(page);
  await page.screenshot({ path: ".screenshots/link-host/link-host-warning.png" });
  await field.fill("https://example.com/");
  await expect(page.locator(".satrain-field-hint")).toHaveCount(0);
});

for (const [theme, lang] of [
  ["dark", "en"],
  ["light", "ar"],
] as const) {
  test(`EC-LNK-03 the host warning is readable in ${theme}/${lang} (screenshot)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto("/");
    await pick(page, "Theme", theme);
    await openIn(page, lang);
    await expect(docSurface(page)).toBeVisible();
    await docSurface(page)
      .locator("p")
      .first()
      .dblclick({ position: { x: 20, y: 8 } });
    await page.keyboard.press("ControlOrMeta+k");
    const field = page.locator("input[type=url]").first();
    await field.fill("https://аpple.com/login");
    await expect(page.locator(".satrain-chip[data-tone=warning]")).toBeVisible();
    await settled(page);
    await page.screenshot({ path: `.screenshots/link-host/link-host-${theme}-${lang}.png` });
  });
}
