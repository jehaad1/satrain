import { expect, type Locator, type Page, test } from "@playwright/test";
import { docSurface, settled } from "./helpers.ts";

/**
 * Text side by side and pictures, by hand (docs/internals/edge-cases.md EC-CON-11/12, EC-HND-14, EC-DND-26,
 * EC-MED-58/60): what only a real layout and a real pointer can show.
 */

const p = (text: string): unknown => ({ type: "paragraph", content: [{ type: "text", text }] });
const DOC = {
  type: "doc",
  content: [
    p("First"),
    {
      type: "columns",
      content: [
        { type: "column", content: [p("left one"), p("left two")] },
        { type: "column", content: [p("right one"), p("right two")] },
      ],
    },
    p("Last"),
  ],
};

async function open(page: Page, doc: unknown = DOC, dir: "ltr" | "rtl" = "ltr"): Promise<void> {
  await page.goto(dir === "rtl" ? "/?lang=ar" : "/");
  await expect(docSurface(page)).toBeVisible();
  await page.evaluate((json) => window.__satrain?.["doc"]?.setContent(json as never), doc);
  await page.evaluate(() => document.fonts.ready);
}

const line = (page: Page): Locator => page.locator(".satrain-column-line");
const grip = (page: Page): Locator => page.getByRole("button", { name: /Drag to move/ });
const para = (page: Page, text: string): Locator =>
  docSurface(page).locator("p").filter({ hasText: text }).first();

async function box(at: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const b = await at.boundingBox();
  if (!b) throw new Error("not on the page");
  return b;
}

/** The part of the row each column has, out of a hundred. */
async function shares(page: Page): Promise<number[]> {
  const all = await docSurface(page).locator(".satrain-column").all();
  const widths = await Promise.all(all.map(async (c) => (await box(c)).width));
  const sum = widths.reduce((a, b) => a + b, 0);
  return widths.map((w) => Math.round((w / sum) * 100));
}

/** Go into the gap between the two columns, where the line comes. */
async function toLine(page: Page): Promise<{ x: number; y: number }> {
  const [a, b] = await Promise.all([box(para(page, "left one")), box(para(page, "right one"))]);
  const [first, second] = a.x < b.x ? [a, b] : [b, a];
  const at = { x: (first.x + first.width + second.x) / 2, y: a.y + a.height };
  await page.mouse.move(at.x - 6, at.y);
  await page.mouse.move(at.x, at.y, { steps: 3 });
  await expect(line(page)).toBeVisible();
  return at;
}

for (const dir of ["ltr", "rtl"] as const) {
  test(`EC-CON-11 the line between two columns goes with the pointer, says the shares, and a double press makes them even (${dir})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 900 });
    await open(page, DOC, dir);
    expect(await shares(page)).toEqual([50, 50]);
    const at = await toLine(page);
    await page.mouse.down();
    await page.mouse.move(at.x + 100, at.y, { steps: 8 });
    // The line is under the pointer, and the words beside it tell what each side has.
    const l = await box(line(page));
    expect(Math.abs(l.x + l.width / 2 - (at.x + 100))).toBeLessThanOrEqual(2);
    const told = await line(page).locator(".satrain-column-line__share").allTextContents();
    await page.mouse.up();
    const now = await shares(page);
    if (dir === "ltr") expect(now[0]).toBeGreaterThan(55);
    else expect(now[0]).toBeLessThan(45);
    expect(told).toHaveLength(2);
    // One step: undo gives the page back as it was.
    await page.evaluate(() => window.__satrain?.["doc"]?.commands.undo());
    await expect.poll(() => shares(page)).toEqual([50, 50]);
    await page.evaluate(() => window.__satrain?.["doc"]?.commands.redo());
    await expect.poll(() => shares(page)).toEqual(now);
    await settled(page);
    const again = await toLine(page);
    await page.mouse.dblclick(again.x, again.y);
    await expect.poll(() => shares(page)).toEqual([50, 50]);
  });
}

test("EC-CON-12 columns without room for two stand under each other, and have no line to drag", async ({
  page,
}) => {
  await page.setViewportSize({ width: 420, height: 900 });
  await open(page);
  const [a, b] = await Promise.all([box(para(page, "left two")), box(para(page, "right one"))]);
  expect(b.y).toBeGreaterThan(a.y + a.height - 1);
  expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1);
  await page.mouse.move(a.x + a.width / 2, a.y + a.height + 2);
  await page.mouse.move(a.x + a.width / 2 + 4, a.y + a.height + 4, { steps: 4 });
  await page.waitForTimeout(300);
  await expect(line(page)).toHaveCount(0);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(wide).toBeLessThanOrEqual(0);
});

test("EC-HND-14 the handle of a block in the second column is reached across the gap, and takes that block", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await open(page);
  const right = await box(para(page, "right two"));
  const y = right.y + right.height / 2;
  await page.mouse.move(right.x + 30, y);
  await page.mouse.move(right.x + 24, y);
  await expect(grip(page)).toBeVisible();
  await settled(page);
  const g = await box(grip(page));
  // It stands in the gap, beside its own block and not at the edge of the page.
  expect(g.x).toBeGreaterThan(right.x - 60);
  expect(g.x + g.width).toBeLessThanOrEqual(right.x + 1);
  // The hand goes there slowly, step by step: the handle stays where it is.
  await page.mouse.move(g.x + g.width / 2, y, { steps: 12 });
  const still = await box(grip(page));
  expect(Math.abs(still.x - g.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(still.y - g.y)).toBeLessThanOrEqual(1);
  const first = await box(para(page, "First"));
  await page.mouse.down();
  await page.mouse.move(g.x + 8, g.y - 8, { steps: 3 });
  await page.mouse.move(first.x + 60, first.y + 2, { steps: 12 });
  await expect(page.locator(".satrain-drop-indicator")).toBeVisible();
  await page.mouse.up();
  await expect
    .poll(() =>
      page.evaluate(() => window.__satrain?.["doc"]?.tiptap.state.doc.firstChild?.textContent),
    )
    .toBe("right two");
});

test("EC-DND-26 dragging a block to the end of the page makes the page no longer, wider or scrollable", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await open(page);
  const size = (): Promise<number[]> =>
    page.evaluate(() => {
      const el = document.documentElement;
      return [el.scrollHeight, el.scrollWidth, el.clientWidth];
    });
  const from = await box(para(page, "First"));
  await page.mouse.move(from.x + 30, from.y + 8);
  await page.mouse.move(from.x + 24, from.y + 8);
  await expect(grip(page)).toBeVisible();
  await settled(page);
  const before = await size();
  const g = await box(grip(page));
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + 12, g.y + 12, { steps: 3 });
  for (const [x, y] of [
    [600, 600],
    [1195, 895],
    [4, 895],
  ] as const) {
    await page.mouse.move(x, y, { steps: 6 });
    await expect(page.locator(".satrain-drag-ghost")).toHaveCount(1);
    expect(await size()).toEqual(before);
  }
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator(".satrain-drag-ghost")).toHaveCount(0);
  await expect(docSurface(page).locator("p").first()).toHaveText("First");
});

/** A picture of 600 by 400, small enough to be an address. */
const picture = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 400;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#5b8c7a";
    ctx.fillRect(0, 0, 600, 400);
    return canvas.toDataURL("image/png");
  });

test("EC-MED-58 a picture that is made very small keeps its shape: the corners get smaller with it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await open(page);
  const src = await picture(page);
  // The width is a share of the page, out of a hundred.
  const corner = async (width: number): Promise<{ radius: number; side: number }> => {
    await page.evaluate(
      ([json]) => window.__satrain?.["doc"]?.setContent(json as never),
      [{ type: "doc", content: [{ type: "image", attrs: { src, width } }, p("after")] }],
    );
    const img = docSurface(page).locator("img").first();
    await expect(img).toBeVisible();
    await expect.poll(async () => (await box(img)).height).toBeGreaterThan(8);
    return docSurface(page)
      .locator(".satrain-media__frame")
      .first()
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        // "min(10px, 12%)": the smaller of a length and a share of the width.
        const said = getComputedStyle(el).borderTopLeftRadius;
        const all = [...said.matchAll(/([\d.]+)(px|%)/g)].map(([, n, unit]) =>
          unit === "%" ? (Number(n) * r.width) / 100 : Number(n),
        );
        return { radius: Math.min(...all), side: Math.min(r.width, r.height) };
      });
  };
  const big = await corner(100);
  const small = await corner(6);
  expect(big.radius).toBeGreaterThan(0);
  expect(small.radius).toBeLessThan(big.radius);
  expect(small.radius / small.side).toBeLessThanOrEqual(0.2);
});

test("EC-MED-60 a picture whose address is refused says so, and can be chosen and deleted", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await open(page, {
    type: "doc",
    content: [p("before"), { type: "image", attrs: { src: "javascript:alert(1)" } }, p("after")],
  });
  const said = docSurface(page)
    .getByText("This picture didn’t load")
    .or(docSurface(page).getByText("This picture didn't load"));
  await expect(said).toBeVisible();
  await said.click();
  await page.keyboard.press("Backspace");
  await expect(said).toHaveCount(0);
  await expect(docSurface(page).locator("p")).toHaveText(["before", "after"]);
});
