import { expect, type Page, test } from "@playwright/test";

/** What a person sees between two states: nothing comes and goes for nobody, nothing on offer vanishes while it is meant. */

const first = (page: Page) => page.locator(".satrain-prose > p").first();

/** For every frame from now on: is the bar over the words there, and how clear are the paragraphs? */
const watch = (page: Page) =>
  page.evaluate(() => {
    const seen: { bar: boolean; faint: string[] }[] = [];
    Object.assign(window, { __seen: seen });
    const look = (): void => {
      const faint: string[] = [];
      for (const p of document.getElementsByTagName("p"))
        if (p.textContent && Number(getComputedStyle(p).opacity) < 0.95) faint.push(p.textContent);
      const bars = [...document.getElementsByClassName("satrain-bubble")];
      seen.push({ bar: bars.some((b) => !b.hasAttribute("data-leaving")), faint });
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
const seen = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { __seen: { bar: boolean; faint: string[] }[] }).__seen,
  );

for (const [hand, held, between] of [
  ["a quick hand", 40, 130],
  ["a slow hand", 60, 290],
] as const)
  test(`EC-OVL-30 three presses mark a block: its bar comes once, not between the second and the third (${hand})`, async ({
    page,
  }) => {
    await page.goto("/look.html");
    const box = await first(page).boundingBox();
    if (!box) throw new Error("no text");
    await page.mouse.click(box.x + 60, box.y + 12); // what the bar needs is here
    await page.waitForTimeout(700);
    await watch(page);
    for (const n of [1, 2, 3]) {
      await page.mouse.down({ clickCount: n });
      await page.waitForTimeout(held);
      await page.mouse.up({ clickCount: n });
      await page.waitForTimeout(between);
    }
    await expect(page.locator(".satrain-bubble[data-ready]")).toBeVisible();
    const bars = (await seen(page)).map((f) => f.bar);
    expect(bars.slice(bars.indexOf(true)).includes(false)).toBe(false);
  });

test("EC-INP-31 Enter in the middle of a line: the words that move down are never faint", async ({
  page,
}) => {
  await page.goto("/look.html");
  await first(page).click({ position: { x: 90, y: 12 } });
  // The blocks move softly once the tools beside them are here.
  await first(page).hover();
  await expect(page.locator(".satrain-handle-row")).toBeVisible();
  await page.waitForTimeout(300);
  await watch(page);
  await page.keyboard.press("Enter");
  await page.waitForTimeout(400);
  expect([...new Set((await seen(page)).flatMap((f) => f.faint))]).toEqual([]);
});

for (const [lang, typed, name] of [
  ["en", "tom", "Tomorrow"],
  ["ar", "غد", "غد"],
] as const)
  test(`EC-INP-32 a day stays on offer while its name is typed (${lang})`, async ({ page }) => {
    await page.goto(`/look.html?lang=${lang}`);
    await first(page).click();
    await page.keyboard.type(" @");
    const rows = page.getByRole("option");
    await expect(rows).toHaveCount(2);
    for (const letter of typed) {
      await page.keyboard.type(letter);
      await expect(rows.filter({ hasText: name })).toHaveCount(1);
    }
    await page.keyboard.press("Enter");
    await expect(rows).toHaveCount(0);
    await expect(first(page)).not.toContainText("@");
  });

test("EC-AI-07 Enter while AI writes does nothing; then the keyboard is on the answer most people give", async ({
  page,
}) => {
  await page.goto("/ai.html?word=300");
  await page.locator(".satrain-prose > p").first().click({ clickCount: 3 });
  await expect(page.locator(".satrain-bubble[data-ready]")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+j");
  await expect(page.getByRole("option", { name: "Rewrite" })).toBeVisible();
  await page.keyboard.press("Enter");
  const panel = page.locator(".satrain-ai-result");
  await expect(panel).toBeVisible();
  await expect(panel).toBeFocused();
  await page.keyboard.press("Enter"); // a hand that is too fast
  await expect(panel.getByRole("button", { name: "Replace", exact: true })).toBeFocused();
  // New from the first to the last word: the old ones are marked in the page, not said twice.
  await expect(panel.locator("del, ins")).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(panel).toHaveCount(0);
  await expect(page.locator(".satrain-prose > p").first()).toHaveText(/^Short books/);
});

test("EC-AI-21 Enter still held from the question does not press the answer's button", async ({
  page,
}) => {
  await page.goto("/ai.html?word=60");
  const words = page.locator(".satrain-prose > p").first();
  const before = await words.innerText();
  await words.click({ clickCount: 3 });
  await expect(page.locator(".satrain-bubble[data-ready]")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+j");
  await expect(page.getByRole("option", { name: "Rewrite" })).toBeVisible();
  await page.keyboard.down("Enter");
  const yes = page.locator(".satrain-ai-result").getByRole("button", { name: "Replace" });
  await expect(yes).toBeFocused();
  for (let i = 0; i < 5; i++) await page.keyboard.down("Enter"); // the key repeats
  await page.waitForTimeout(200);
  await expect(yes).toBeFocused();
  await expect(words).toHaveText(before);
  await page.keyboard.up("Enter");
  await page.keyboard.press("Enter");
  await expect(words).toHaveText(/^Short books/);
});

for (const key of ["q", "Backspace", "Enter", " "])
  for (const [where, open] of [
    ["the selection toolbar", (page: Page) => page.keyboard.press("Alt+F10")],
    [
      "a menu",
      (page: Page) =>
        page.locator(".satrain-bubble").getByRole("button", { name: /^More/ }).click(),
    ],
  ] as const)
    test(`EC-INP-30 ${JSON.stringify(key)} in ${where} never writes in the page`, async ({
      page,
    }) => {
      await page.goto("/look.html");
      await first(page).click({ clickCount: 3 });
      await expect(page.locator(".satrain-bubble[data-ready]")).toBeVisible();
      const words = await first(page).innerText();
      await open(page);
      const outside = (): Promise<boolean> =>
        page.evaluate(() => !document.activeElement?.closest(".satrain-prose"));
      await expect.poll(outside).toBe(true);
      await page.keyboard.press(key);
      await page.waitForTimeout(150);
      expect(await first(page).innerText()).toBe(words);
    });

test("EC-CMT-30 the button of a comment is there with the first letter, and gone with the last", async ({
  page,
}) => {
  await page.goto("/collab.html");
  await first(page).dblclick({ position: { x: 8, y: 12 } });
  await expect(page.locator(".satrain-bubble[data-ready]")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Alt+m");
  const send = page.getByRole("button", { name: "Comment", exact: true }).last();
  await expect(send).toBeDisabled();
  const states = (): Promise<boolean> =>
    send.evaluate(
      (el) =>
        new Promise<boolean>((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => done((el as HTMLButtonElement).disabled)),
          ),
        ),
    );
  await page.keyboard.press("a");
  expect(await states()).toBe(false);
  await page.keyboard.press("Backspace");
  expect(await states()).toBe(true);
});

test("EC-SYN-70 the face of somebody who is not in the text is softer than their color", async ({
  page,
}) => {
  await page.goto("/collab.html");
  const face = page.locator(".satrain-people__face[data-away]").first();
  await expect(face).toBeVisible();
  const { shown, full } = await face.evaluate((el) => {
    const probe = el.appendChild(document.createElement("i"));
    probe.style.background = "var(--satrain-presence-color, transparent)";
    const own = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return { shown: getComputedStyle(el).backgroundColor, full: own };
  });
  expect(full).not.toBe("rgba(0, 0, 0, 0)");
  expect(shown).not.toBe(full);
});
