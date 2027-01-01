import { expect } from "@playwright/test";
import { settled } from "./helpers.ts";
import { test } from "./test.ts";

/** The tools a block carries itself: language and copy on code, the sign of a callout. */
test.beforeEach(async ({ page }) => {
  await page.goto("/look.html?lang=en");
  await page.locator(".satrain-code code span").first().waitFor();
});

test("code: the bar comes with the pointer, sets the language, and typing puts it away", async ({
  page,
}) => {
  const code = page.locator(".satrain-code").first();
  await code.hover();
  const bar = code.locator(".satrain-code__tools");
  await expect(bar).toHaveCSS("opacity", "1");
  await bar.getByRole("button", { name: "Language" }).click();
  const menu = page.getByRole("menu", { name: "Language" });
  await expect(menu.getByRole("menuitemradio", { name: "TypeScript" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  // The bar stays while its list is open, although the pointer left the code.
  await menu.getByText("Python").hover();
  await expect(bar).toHaveCSS("opacity", "1");
  await menu.getByText("Python").click();
  await expect(bar.getByRole("button", { name: "Language" })).toHaveText("Python");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(bar.getByRole("button", { name: "Language" })).toHaveText("TypeScript");

  await code.getByText("return").click();
  await expect(bar).toHaveCSS("opacity", "1");
  await page.keyboard.type("x");
  await expect(bar).toHaveCSS("opacity", "0");
  await page.mouse.move(300, 300);
});

test("code: copy gives the code itself and says so in place", async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "only Chromium lets a test read the clipboard");
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const code = page.locator(".satrain-code").first();
  await code.hover();
  await code.getByRole("button", { name: "Copy code" }).click();
  await expect(code.getByRole("button", { name: "Copied" })).toBeVisible();
  const words = await code.locator("code").evaluate((el) => el.textContent);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(words);
  await expect(code.getByRole("button", { name: "Copy code" })).toBeVisible({ timeout: 4000 });
});

test("callout: the sign opens its choices; a kind, an emoji and neither are one step each", async ({
  page,
}) => {
  const callout = page.locator(".satrain-callout").first();
  const sign = callout.locator(".satrain-callout__icon");
  await sign.click();
  const look = page.getByRole("dialog", { name: "Callout icon" });
  await expect(look.getByRole("combobox")).toBeFocused();
  await look.getByRole("button", { name: "Success" }).click();
  await expect(callout).toHaveAttribute("data-variant", "success");
  await expect(look).toHaveCount(0);

  await sign.click();
  await page.keyboard.type("rocket");
  await page.keyboard.press("Enter");
  await expect(sign).toHaveText("🚀");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(sign).toHaveText("");
  await expect(callout).toHaveAttribute("data-variant", "success");

  // A press on the sign again closes it, and Escape does; the page has not moved.
  const y = await page.evaluate(() => scrollY);
  await sign.click();
  await expect(look).toBeVisible();
  await sign.click();
  await expect(look).toHaveCount(0);
  await sign.click();
  await expect(look).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(look).toHaveCount(0);
  expect(await page.evaluate(() => scrollY)).toBe(y);
});

test("the handle stays, pressed, while its menu is open, and does not blink when it is pressed", async ({
  page,
}) => {
  await page.goto("/look.html");
  const p = page.locator(".satrain-prose > p").first();
  await p.hover();
  const grip = page.locator(".satrain-handle:not([data-leaving]) .satrain-grip");
  await expect(grip).toBeVisible();
  await page.locator("body").evaluate((body) => {
    const seen = window as unknown as { __gone: number };
    seen.__gone = 0;
    const look = (): void => {
      if (!body.querySelector(".satrain-handle:not([data-leaving])")) seen.__gone++;
      requestAnimationFrame(look);
    };
    look();
  });
  await grip.click();
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(grip).toHaveAttribute("aria-expanded", "true");
  expect(await page.evaluate(() => (window as unknown as { __gone: number }).__gone)).toBe(0);
});

test("an empty block says what it is: a heading its name, a paragraph how to add blocks, and only with the caret in it", async ({
  page,
}) => {
  await page.goto("/look.html");
  await page.locator(".satrain-prose > p").last().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  const hint = page.locator(".satrain-prose .is-block-empty");
  await expect(hint).toHaveAttribute("data-placeholder", "Write, or type / for blocks");
  await page.keyboard.type("## ");
  await expect(hint).toHaveAttribute("data-placeholder", "Heading 2");
  await page.keyboard.type("x");
  await expect(hint).toHaveCount(0);
  await page.keyboard.press("Enter");
  await page.keyboard.type("- ");
  await expect(hint).toHaveCount(0);
});

test("pressing the sign of a callout takes the caret there: closing the choice and typing writes in the callout", async ({
  page,
}) => {
  await page.goto("/look.html");
  const callout = page.locator(".satrain-callout").first();
  await callout.locator(".satrain-callout__icon").click();
  await expect(page.getByPlaceholder("Search emoji")).toBeFocused();
  await page.keyboard.press("Escape");
  await page.keyboard.type(" Go early.");
  await expect(callout).toContainText("nearly empty. Go early.");
});

test("a toggle opens and closes with its text behind the edge, never over the block below, and without a last jump", async ({
  page,
}) => {
  const folds = await page.evaluate(() => CSS.supports("interpolate-size", "allow-keywords"));
  test.skip(!folds, "without `interpolate-size` a toggle opens and closes at once");
  await page.goto("/look.html");
  await page.locator("div.satrain-toggle").first().scrollIntoViewIfNeeded();
  const frames = await page.locator("body").evaluate(async (body) => {
    const content = body.querySelector(".satrain-toggle__content");
    const button = body.querySelector<HTMLElement>(".satrain-toggle__chevron");
    if (!content || !button) throw new Error("no toggle");
    const out: { height: number; margin: string }[] = [];
    const watch = async (): Promise<void> => {
      for (let i = 0; i < 40; i++) {
        await new Promise(requestAnimationFrame);
        const s = getComputedStyle(content);
        if (s.display !== "none")
          out.push({ height: Number.parseFloat(s.blockSize), margin: s.overflowClipMargin });
      }
    };
    button.click();
    await watch();
    button.click();
    await watch();
    return out;
  });
  const full = Math.max(...frames.map((f) => f.height));
  // (Safari has no `overflow-clip-margin`, so there the edge is always the edge.)
  const margins = await page.evaluate(() => CSS.supports("overflow-clip-margin", "0px"));
  for (const f of frames) if (margins && f.height < full - 1) expect(f.margin).toBe("0px");
  expect(frames.at(-1)?.height).toBeLessThan(1.5);
});

test("a list that goes on fades at the edge where it is cut and only there, and the row in hand is never under the fade", async ({
  page,
  browserName,
}) => {
  await page.goto("/look.html");
  await page.locator(".satrain-prose > p").first().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const menu = page.locator(".satrain-slash");
  await expect(menu).toBeVisible();
  await settled(page);
  const edges = () =>
    menu.evaluate((el) =>
      ["::before", "::after"].map((side) => Number(getComputedStyle(el, side).opacity)),
    );
  if (browserName === "chromium") await expect.poll(edges).toEqual([0, 1]);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("ArrowDown");
    const row = await menu.locator('[data-highlighted="true"]').boundingBox();
    const box = await menu.boundingBox();
    if (!row || !box) throw new Error("no layout");
    expect(row.y + row.height).toBeLessThanOrEqual(box.y + box.height - 30);
  }
  await menu.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  if (browserName === "chromium") await expect.poll(edges).toEqual([1, 0]);
});

test("the block menu starts where the text starts", async ({ page }) => {
  for (const lang of ["en", "ar"]) {
    await page.goto(`/look.html?lang=${lang}`);
    const p = page.locator(".satrain-prose > p").first();
    await p.hover();
    await page.locator(".satrain-handle:not([data-leaving]) .satrain-grip").click();
    await settled(page);
    const text = await p.boundingBox();
    const menu = await page.locator(".satrain-menu:not([data-leaving])").boundingBox();
    if (!text || !menu) throw new Error("no layout");
    const off = lang === "en" ? menu.x - text.x : menu.x + menu.width - text.x - text.width;
    expect(Math.abs(off)).toBeLessThanOrEqual(1);
  }
});

test("EC-INP-27 on a slow first visit Enter waits for the menu that was typed for", async ({
  page,
}) => {
  await page.route(/blocks\/slash-menu\.tsx/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500));
    await route.continue();
  });
  await page.goto("/look.html?empty");
  const prose = page.locator(".satrain-prose[contenteditable=true]");
  await prose.click();
  await page.keyboard.type("/bull");
  await expect(page.locator(".satrain-menu, .satrain-slash")).toHaveCount(0); // not here yet
  await page.keyboard.press("Enter");
  await expect(prose.locator("ul > li")).toHaveCount(1, { timeout: 10_000 });
  await expect(prose).not.toContainText("/bull");
  await page.keyboard.type("Milk");
  await expect(prose.locator("ul > li")).toHaveText("Milk");
});
