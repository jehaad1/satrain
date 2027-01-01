import { expect, type Page, test } from "@playwright/test";

// What leaves the screen: paper, and a system that paints with a few colors of its own.
const PROSE = ".satrain-prose[contenteditable=true]";
const text = (value: string) => ({ type: "text", text: value });
const p = (value: string) => ({ type: "paragraph", content: [text(value)] });
const cell = (value: string, width: number) => ({
  type: "tableCell",
  attrs: { colwidth: [width] },
  content: [p(value)],
});

async function open(page: Page, content: readonly object[]): Promise<void> {
  await page.goto("/hosts.html?in=page");
  await expect(page.locator(PROSE)).toBeVisible();
  await page.evaluate(
    (doc) => {
      const own = window as unknown as {
        __satrain: Record<string, { setContent(doc: object): void }>;
      };
      own.__satrain["doc"]?.setContent(doc);
    },
    { type: "doc", content },
  );
}

/** How light a computed color is, 0 to 1. */
const light = (page: Page, selector: string, what: "color" | "backgroundColor"): Promise<number> =>
  page
    .locator(selector)
    .first()
    .evaluate((el, name) => {
      const [r = 0, g = 0, b = 0] = (getComputedStyle(el)[name].match(/[\d.]+/g) ?? []).map(Number);
      return (r + g + b) / 765;
    }, what);

test("EC-MOD-07 a dark page is light on paper, and keeps the fills that mean something", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await open(page, [
    p("Words"),
    { type: "callout", attrs: { variant: "warning" }, content: [p("Mind this")] },
  ]);
  await expect.poll(() => light(page, `${PROSE} > p`, "color")).toBeGreaterThan(0.8);
  // Chromium takes back the system's dark on paper; the app's own dark (an attribute) is the harder case.
  for (const theme of ["the system's", "the app's"]) {
    if (theme === "the app's")
      await page
        .locator(".satrain-root")
        .first()
        .evaluate((el) => el.setAttribute("data-satrain-theme", "dark"));
    await page.emulateMedia({ colorScheme: "dark", media: "print" });
    expect(await light(page, `${PROSE} > p`, "color"), theme).toBeLessThan(0.3);
    expect(
      await light(page, `${PROSE} .satrain-callout`, "backgroundColor"),
      theme,
    ).toBeGreaterThan(0.8);
    await page.emulateMedia({ colorScheme: "dark", media: "screen" });
  }
  const exact = await page
    .locator(`${PROSE} .satrain-callout`)
    .evaluate((el) => getComputedStyle(el).getPropertyValue("print-color-adjust"));
  expect(exact).toBe("economy");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(`${PROSE} .satrain-callout`)).toHaveCSS("print-color-adjust", "exact");
});

test("EC-TBL-16 a table that is wider than the paper is printed whole, and a heading stays with its text", async ({
  page,
}) => {
  await page.setViewportSize({ width: 760, height: 900 });
  const row = (words: string) => ({
    type: "tableRow",
    content: [1, 2, 3, 4, 5].map((i) => cell(`${words} ${i}`, 260)),
  });
  await open(page, [
    { type: "heading", attrs: { level: 2 }, content: [text("Costs")] },
    { type: "table", content: [row("Head"), row("Some words in cell")] },
  ]);
  const room = () =>
    page.locator(`${PROSE} table`).evaluate((table) => {
      const page = table.closest(".satrain-prose")?.getBoundingClientRect().width ?? 0;
      return page - table.getBoundingClientRect().width;
    });
  await expect.poll(room).toBeLessThan(-300);
  await page.emulateMedia({ media: "print" });
  expect(await room()).toBeGreaterThanOrEqual(-1);
  await expect(page.locator(`${PROSE} h2`)).toHaveCSS("break-after", "avoid");
  await expect(page.locator(`${PROSE} tr`).first()).toHaveCSS("break-inside", "avoid");
});

test("EC-A11-06 the arrow of a toggle shows in high contrast", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium has forced colors");
  await page.emulateMedia({ forcedColors: "active" });
  await open(page, [
    {
      type: "toggle",
      content: [
        { type: "toggleSummary", content: [text("More")] },
        { type: "toggleContent", content: [p("Inside")] },
      ],
    },
  ]);
  const arrow = page.locator(`${PROSE} .satrain-toggle__chevron`);
  await expect(arrow).toBeVisible();
  const paint = await arrow.evaluate((el) => {
    const probe = document.body.appendChild(document.createElement("i"));
    probe.style.color = "CanvasText";
    const wanted = getComputedStyle(probe).color;
    probe.remove();
    return { wanted, is: getComputedStyle(el, "::before").backgroundColor };
  });
  expect(paint.is).toBe(paint.wanted);
});

test("EC-A11-06 with letters twice as large the list of / still fits a narrow window", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, [p("Words")]);
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await page.locator(`${PROSE} > p`).click();
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const list = page.locator(".satrain-slash");
  await expect(list).toBeVisible();
  await expect
    .poll(async () => {
      const at = await list.boundingBox();
      return at ? Math.max(-at.x, at.x + at.width - 390) : 999;
    })
    .toBeLessThanOrEqual(0);
});
