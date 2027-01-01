import { expect, type FrameLocator, type Locator, type Page, test } from "@playwright/test";
import { box, settled } from "./helpers.ts";

// Where an app puts an editor (`apps/playground/src/hosts.tsx`): everything it opens has to follow it there.
const PLACES = ["panel", "dialog", "frame", "shadow", "moved", "header", "hidden", "two"] as const;
type Place = (typeof PLACES)[number];

interface Host {
  readonly in: Page | FrameLocator;
  readonly text: Locator;
  readonly lines: Locator;
}

async function open(page: Page, place: Place, rtl = false): Promise<Host> {
  await page.setViewportSize({ width: 1100, height: 860 });
  await page.goto(`/hosts.html?in=${place}${rtl ? "&rtl" : ""}`);
  if (place === "hidden") {
    await page.waitForTimeout(400); // the editor is built while nobody sees it
    await page.locator("#show").click();
  }
  const where = place === "frame" ? page.frameLocator("#host") : page;
  const text = where.locator(".satrain-prose[contenteditable=true]").nth(place === "two" ? 1 : 0);
  await expect(text).toBeVisible();
  return { in: where, text, lines: text.locator("> p") };
}

/** The empty space between two boxes, one over the other. */
const between = async (a: Locator, b: Locator): Promise<number> => {
  const [x, y] = [await box(a), await box(b)];
  return Math.max(x.top - y.bottom, y.top - x.bottom);
};

const endOf = async (page: Page, line: Locator): Promise<void> => {
  await line.click();
  await line.evaluate((el) => {
    const selection = (el.ownerDocument.defaultView ?? window).getSelection();
    selection?.selectAllChildren(el);
    selection?.collapseToEnd();
  });
  await page.waitForTimeout(60);
};

for (const place of PLACES)
  for (const rtl of [false, true])
    test(`EC-HST-01 the list of / stands at its line in a ${place}${rtl ? ", Arabic" : ""}`, async ({
      page,
    }) => {
      const host = await open(page, place, rtl);
      await endOf(page, host.lines.first());
      await page.keyboard.press("Enter");
      await page.keyboard.type("/");
      const list = host.in.locator(".satrain-slash");
      await expect(list).toBeVisible();
      await settled(page);
      const line = host.lines.nth(1);
      const gap = await between(list, line);
      expect(gap).toBeGreaterThanOrEqual(-1);
      expect(gap).toBeLessThan(16);
      const [l, m] = [await box(line), await box(list)];
      expect(Math.abs(rtl ? l.right - m.right : l.left - m.left)).toBeLessThan(12);
      // Esc closes the list, and nothing around the editor.
      await page.keyboard.press("Escape");
      await expect(list).toHaveCount(0);
      await expect(host.text).toBeVisible();
      await page.keyboard.press("Backspace");
      await page.keyboard.type("/");
      await expect(list).toBeVisible();
      await list.getByRole("option").nth(2).click();
      await expect(host.text.locator("> h2")).toHaveCount(1);
      await page.keyboard.type("Next");
      await expect(host.text.locator("> h2")).toHaveText("Next");
    });

for (const place of PLACES) {
  test(`EC-HST-02 words are marked and linked in a ${place}`, async ({ page }) => {
    const host = await open(page, place);
    const line = host.lines.first();
    await line.dblclick({ position: { x: 45, y: 12 } });
    const bar = host.in.locator(".satrain-bubble[data-ready]");
    await expect(bar).toBeVisible();
    await settled(page);
    const gap = await between(bar, line);
    expect(gap).toBeGreaterThanOrEqual(-1);
    expect(gap).toBeLessThan(20);
    await bar.getByRole("button", { name: "Bold" }).click();
    await expect(line.locator("strong")).toHaveText("first");
    await page.keyboard.press("ControlOrMeta+k");
    const address = host.in.getByRole("textbox", { name: /link|address|url/i });
    await expect(address).toBeFocused();
    await page.keyboard.type("example.com");
    await page.keyboard.press("Enter");
    await expect(line.locator("a")).toHaveAttribute("href", /example\.com/);
    await expect(host.text).toBeVisible();
  });

  test(`EC-HST-03 a block is dragged to where the line shows in a ${place}`, async ({ page }) => {
    const host = await open(page, place);
    const [from, to] = [host.lines.first(), host.text.locator("> ul:not([data-type])").first()];
    await from.hover();
    const grip = host.in.locator(".satrain-handle[data-ready] .satrain-grip");
    await expect(grip).toBeVisible();
    await settled(page);
    const [g, f, t] = [await box(grip), await box(from), await box(to)];
    expect(Math.abs((g.top + g.bottom) / 2 - (f.top + Math.min(f.height, 30) / 2))).toBeLessThan(8);
    const frame = place === "frame" ? await page.locator("#host").boundingBox() : null;
    const [dx, dy] = [frame?.x ?? 0, frame?.y ?? 0];
    await page.mouse.move(dx + (g.left + g.right) / 2, dy + (g.top + g.bottom) / 2);
    await page.mouse.down();
    await page.mouse.move(dx + t.left + 60, dy + t.top + 4, { steps: 12 });
    const drop = host.in.locator(".satrain-drop-indicator").first();
    await expect(drop).toBeVisible();
    // The line follows the pointer a frame later; where it comes to rest counts.
    await expect
      .poll(async () => {
        const [d, now] = [await box(drop), await box(to)];
        return Math.max(
          Math.abs((d.top + d.bottom) / 2 - now.top) / 14,
          Math.abs(d.left - now.left) / 28,
        );
      })
      .toBeLessThan(1);
    await page.mouse.up();
    await expect(host.text.locator("> *").nth(1)).not.toHaveText(/first line/);
    await expect(host.text.getByText("The first line of the text is here.")).toHaveCount(1);
  });
}

test("EC-HST-04 the app takes the editor away in the middle of a drag: nothing of it stays", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const host = await open(page, "header");
  await host.lines.first().hover();
  const grip = page.locator(".satrain-handle[data-ready] .satrain-grip");
  await expect(grip).toBeVisible();
  const g = await box(grip);
  await page.mouse.move((g.left + g.right) / 2, (g.top + g.bottom) / 2);
  await page.mouse.down();
  await page.mouse.move(g.left + 90, g.top + 120, { steps: 6 });
  await expect(page.locator("html")).toHaveClass(/satrain-dragging/);
  await page.evaluate(() => (window as unknown as { __leave(): void }).__leave());
  await page.mouse.move(g.left + 200, g.top + 200, { steps: 4 });
  await expect(page.locator("html")).not.toHaveClass(/satrain-dragging/);
  await page.mouse.up();
  await expect(page.locator('[class*="satrain-"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});
