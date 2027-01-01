import { expect } from "@playwright/test";
import { docSurface } from "./helpers.ts";
import { test } from "./test.ts";

test("equations are drawn with no setup, or by the host's renderer once it has loaded", async ({
  page,
}) => {
  await page.goto("/");
  const equation = docSurface(page).locator(".satrain-math");
  await expect(equation.locator("math msup")).toHaveCount(1);
  await expect(equation.locator("code")).toHaveCount(0);
  await page.goto("/?math");
  await expect(equation.locator(".katex")).toHaveCount(1);
  await expect(equation.locator("code")).toHaveCount(0);
});

test("an equation is drawn again while its source is typed, nothing moves, and Escape puts the old one back", async ({
  page,
}) => {
  await page.goto("/?math");
  const equation = docSurface(page).locator(".satrain-math");
  await expect(equation.locator(".katex")).toHaveCount(1);
  await equation.click();
  const field = equation.getByRole("textbox");
  await field.fill("x^2");
  await expect(equation.locator("annotation")).toHaveText("x^2");
  await field.press("Escape");
  await expect(field).toHaveCount(0);
  await expect(equation.locator("annotation")).toHaveText("e^{i\\pi} + 1 = 0");
});

test("half a formula keeps the last one that made sense, and what nobody knows shows as it was typed", async ({
  page,
}) => {
  await page.goto("/");
  const equation = docSurface(page).locator(".satrain-math");
  await equation.click();
  const field = equation.getByRole("textbox");
  await field.fill("\\sqrt{x}");
  await expect(equation.locator("msqrt")).toHaveCount(1);
  await field.press("End");
  await page.keyboard.type(" + \\frac{1");
  await expect(equation).toHaveAttribute("data-stale", "");
  await expect(equation.locator("msqrt")).toHaveCount(1);
  await page.keyboard.type("}{2}");
  await expect(equation).not.toHaveAttribute("data-stale", "");
  await expect(equation.locator("mfrac")).toHaveCount(1);
  await field.fill("\\nobody{x}");
  await field.press("Enter");
  await expect(equation.locator("code")).toHaveText("\\nobody{x}");
});

test("a root ends where what is under it ends: no gap before the next sign", async ({ page }) => {
  await page.goto("/look.html");
  const root = page.locator("div.satrain-math msqrt").first();
  await expect(root).toBeVisible();
  const gap = () =>
    root.evaluate((el) => {
      const size = Number.parseFloat(getComputedStyle(el).fontSize);
      const inside = el.lastElementChild?.getBoundingClientRect().right ?? 0;
      return ((el.nextElementSibling?.getBoundingClientRect().left ?? 0) - inside) / size;
    });
  await expect.poll(gap).toBeLessThan(0.35);
  expect(await gap()).toBeGreaterThan(-0.01); // WebKit counts the room before a sign as part of the sign
});

const FORMULAS = [
  "E = mc^2",
  "x",
  "\\frac{a}{b}",
  "\\sqrt{x}",
  "\\sum_{i=1}^{n} i",
  "\\int_0^1 x\\,dx",
  "\\frac{\\frac{a}{b}}{c}",
  "\\frac{a}{\\frac{b}{c}}",
  "\\frac{\\frac{a}{b}}{\\frac{c}{d}}",
  "x^{\\frac{1}{2}}",
  "\\sqrt{\\frac{a}{b}}",
  "\\begin{pmatrix}a & b \\\\ c & d\\end{pmatrix}",
  "\\begin{cases}a & b \\\\ c & d \\\\ e & f\\end{cases}",
];

for (const where of ["written", "saved"])
  test(`EC-LOD-23 the page does not move when its equations are drawn: ${where}`, async ({
    page,
  }) => {
    let go = (): void => undefined;
    const held = new Promise<void>((done) => {
      go = done;
    });
    await page.route(/features\/math\/late/, async (route) => {
      await held;
      await route.continue();
    });
    const saved = where === "saved";
    await page.goto(saved ? "/hosts.html?in=saved&only=saved" : "/");
    const content = {
      type: "doc",
      content: FORMULAS.map((latex) => ({ type: "mathBlock", attrs: { latex } })),
    };
    await page.waitForFunction(() => window.__saved ?? window.__satrain?.["doc"]?.isMounted);
    await page.evaluate((json) => {
      if (window.__saved) window.__saved(json);
      else window.__satrain?.["doc"]?.setContent(json);
    }, content);
    const surface = saved ? page.locator("#saved") : docSurface(page);
    const equations = surface.locator("div.satrain-math");
    await expect(equations).toHaveCount(FORMULAS.length);
    await expect(surface.locator("[data-waiting]")).toHaveCount(FORMULAS.length);
    // Without the code that draws it, a page to read shows the source, inside the same room.
    const source = equations.nth(1).locator("code");
    if (saved) await expect(source).toBeVisible();
    else await expect(source).toBeHidden();
    const heights = (): Promise<number[]> =>
      equations.evaluateAll((all) => all.map((el) => el.getBoundingClientRect().height));
    const before = await heights();
    go();
    await expect(surface.locator("[data-drawn]")).toHaveCount(FORMULAS.length);
    await expect(surface.locator("[data-waiting]")).toHaveCount(0);
    const after = await heights();
    for (const [i, height] of after.entries())
      expect(Math.abs(height - (before[i] ?? 0)), FORMULAS[i]).toBeLessThan(5);
  });

test("EC-SEL-33 after a formula is edited the next words go right behind it", async ({ page }) => {
  await page.goto("/");
  const equation = docSurface(page).locator(".satrain-math");
  await equation.click();
  const field = equation.getByRole("textbox");
  await field.fill("x^2");
  await equation.getByRole("button", { name: "Done" }).click();
  await expect(field).toHaveCount(0);
  await page.keyboard.type("Then ");
  await expect(docSurface(page).getByText("Then Simple things should be simple")).toBeVisible();
});
