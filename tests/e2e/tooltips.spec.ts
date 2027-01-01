import { expect, type Page, test } from "@playwright/test";

/** A name stands beside a control for a mouse that rests on it and for the keyboard that came to it, for nothing else. */

const tip = (page: Page) => page.locator(".satrain-tooltip");
/** Longer than a pointer has to rest, and the code of the names needs to arrive. */
const LONG = 1000;
const toolbar = (page: Page) => page.locator(".pg-doc .satrain-toolbar").first();

async function openDesk(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1300, height: 860 });
  await page.goto("/?toolbar");
  await expect(toolbar(page).locator("span.satrain-btn")).toHaveCount(0);
}

test.describe("EC-OVL-29 a finger", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  for (const part of [0, 1, 2, 3] as const)
    test(`no button of the docked bar shows its name after a tap, ${part + 1} of 4`, async ({
      page,
    }) => {
      await page.goto("/look.html");
      const text = page.locator(".satrain-prose > p").first();
      await text.tap();
      const bar = page.locator(".satrain-mobile-toolbar[data-ready]");
      await expect(bar).toBeVisible();
      const buttons = bar.getByRole("button");
      expect(await buttons.count()).toBeGreaterThan(8);
      // Counted again each time: the row follows the caret.
      for (let i = part; i < (await buttons.count()); i += 4) {
        // The row starts over when the caret has come to other buttons: the finger goes there when it stands still.
        await expect(async () => {
          await buttons.nth(i).scrollIntoViewIfNeeded();
          await page.waitForTimeout(50);
          await expect(buttons.nth(i)).toBeInViewport({ ratio: 1, timeout: 100 });
        }).toPass({ timeout: 5000 });
        await buttons.nth(i).tap({ force: true }); // also one that is off now
        await page.waitForTimeout(LONG);
        await expect(tip(page)).toHaveCount(0);
        // What opened is closed, and the focus it had goes back: no reason for a name either.
        await page.keyboard.press("Escape");
        await expect(tip(page)).toHaveCount(0);
        await text.tap();
        await expect(bar).toBeVisible();
      }
    });
});

test("EC-OVL-29 a button that is pressed at once says nothing over what it opened", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/look.html");
  // The very first control of the page: the code of the names arrives after the press.
  await page.locator(".satrain-prose > p").first().hover();
  await page.locator(".satrain-handle-row button").last().click();
  await expect(page.locator(".satrain-menu[data-ready], .satrain-dock")).toBeVisible();
  await page.waitForTimeout(LONG);
  await expect(tip(page)).toHaveCount(0);
});

test("EC-OVL-29 a menu that closes gives the focus back without a name on the button; the next Tab shows one", async ({
  page,
}) => {
  await openDesk(page);
  const kind = toolbar(page).locator("button[aria-haspopup]").first();
  for (const opened of ["press", "keys"] as const) {
    if (opened === "press") await kind.click();
    else {
      await kind.focus();
      await page.keyboard.press("Enter");
    }
    await expect(page.locator(".satrain-menu[data-ready]")).toBeVisible();
    if (opened === "press") await page.mouse.move(5, 5);
    await page.keyboard.press("Escape");
    await expect(page.locator(".satrain-menu")).toHaveCount(0);
    await kind.focus();
    await page.waitForTimeout(LONG);
    await expect(tip(page)).toHaveCount(0);
  }
  await page.keyboard.press("ArrowRight");
  await expect(tip(page)).toBeVisible();
});

test("EC-OVL-29 a name is gone in the frame something opens, also when nobody pressed for it", async ({
  page,
}) => {
  await openDesk(page);
  await toolbar(page).getByRole("button", { name: "Bold", exact: true }).hover();
  await expect(tip(page)).toBeVisible();
  const both = await page.evaluate(async () => {
    for (const el of document.getElementsByClassName("satrain-toolbar"))
      if (el.closest(".pg-doc")) el.querySelector<HTMLElement>("button[aria-haspopup]")?.click();
    let frames = 0;
    let menu = false;
    for (let i = 0; i < 30; i++) {
      // After the frame is painted: a message sent in it arrives then.
      await new Promise<void>((done) =>
        requestAnimationFrame(() => {
          const { port1, port2 } = new MessageChannel();
          port1.onmessage = () => done();
          port2.postMessage(0);
        }),
      );
      const open = document.getElementsByClassName("satrain-menu").length > 0;
      menu ||= open;
      if (open && document.getElementsByClassName("satrain-tooltip").length > 0) frames++;
    }
    return { frames, menu };
  });
  expect(both).toEqual({ frames: 0, menu: true });
});
