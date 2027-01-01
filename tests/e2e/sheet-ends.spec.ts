import { devices, expect, type Page, test } from "@playwright/test";
import { ink, settled } from "./helpers.ts";

/** A sheet of a phone that holds more than it shows: how it ends at the lower edge. Runs in Chromium and in WebKit. */
const { defaultBrowserType: _browser, ...phone } = devices["iPhone 14"];
test.use({ ...phone });

const text = (page: Page) => page.locator(".satrain-prose[contenteditable=true]").first();
const fromBar = (name: string) => async (page: Page) => {
  await text(page).locator("> p").first().tap();
  await page.locator(".satrain-mobile-toolbar").getByRole("button", { name }).first().tap();
};

/** The most that is drawn in the last rows of dots, away from the round corners of the sheet. */
async function inkAtTheEnd(page: Page, scroller: string): Promise<number> {
  const list = page.locator(scroller);
  const box = await list.boundingBox();
  if (!box) throw new Error("no box");
  const dots = await ink(page, list, "allow");
  return dots.filter(([x, y]) => y >= box.height - 4 && x > 44 && x < box.width - 44).length;
}

const SHEETS = [
  {
    name: "turn into",
    url: "/look.html",
    open: fromBar("Turn into"),
    scroller: ".satrain-dock-body",
  },
  { name: "insert", url: "/look.html", open: fromBar("Insert"), scroller: ".satrain-dock-body" },
  {
    name: "a date",
    url: "/?due",
    open: (page: Page) => page.locator(".satrain-due").first().tap(),
    scroller: ".satrain-dock-body",
  },
  {
    name: "the signs of a callout",
    url: "/look.html",
    open: (page: Page) => page.locator(".satrain-callout__icon").first().tap(),
    scroller: ".satrain-dock .satrain-look__grid",
  },
] as const;

for (const { name, url, open, scroller } of SHEETS)
  test(`EC-MOB-37 a sheet that goes on fades at that edge and cuts through no letter: ${name}`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === "firefox", "Playwright has no phone in Firefox");
    await page.setViewportSize({ width: 390, height: 520 });
    await page.goto(url);
    await expect(text(page)).toBeVisible();
    await open(page);
    const list = page.locator(scroller);
    await expect(list).toBeVisible();
    await settled(page);
    const rest = (): Promise<number> =>
      list.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop);
    expect(await rest()).toBeGreaterThan(8);
    // Wherever it is stopped, what is cut is faint before the edge.
    const step = Math.min(23, ((await rest()) - 8) / 4);
    for (let i = 0; i < 4; i++) {
      await list.evaluate((el, y) => el.scrollTo(0, y), i * step);
      await settled(page);
      expect(await inkAtTheEnd(page, scroller), `stopped at ${i * step}`).toBe(0);
    }
    // At the end nothing is faint: the last row is all there.
    await list.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    const faded = (): Promise<string> =>
      list.evaluate((el) => getComputedStyle(el).getPropertyValue("--satrain-fade-end"));
    await expect.poll(faded).toBe("0px");
  });

test("EC-MOB-37 nothing of the bar shows behind the corners of the list that stands in its place", async ({
  page,
}) => {
  await page.goto("/look.html?empty");
  await text(page).tap();
  const bar = page.locator(".satrain-mobile-toolbar");
  const seen = (): Promise<string> =>
    bar.evaluate((el) => getComputedStyle(el, "::before").opacity);
  await expect(bar).toBeVisible();
  await expect.poll(seen).toBe("1");
  await page.keyboard.type("/");
  await expect(page.locator(".satrain-dock-list")).toBeVisible();
  await expect.poll(seen).toBe("0");
  await page.keyboard.press("Backspace");
  await expect(page.locator(".satrain-dock-list")).toHaveCount(0);
  await expect.poll(seen).toBe("1");
});
