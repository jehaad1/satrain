import { expect, type Locator, type Page, test } from "@playwright/test";
import { docSurface, openIn } from "./helpers.ts";

/** EC-LNK-05: what a click on a link does while writing. It says where the link goes, and never takes the caret away. */

const link = (text: string, href: string): unknown => ({
  type: "text",
  text,
  marks: [{ type: "link", attrs: { href, title: null } }],
});
const HREF = "https://example.com/guide";
const card = (page: Page): Locator => page.locator(".satrain-link-card:not([data-leaving])");
const words = (page: Page): Locator => docSurface(page).locator("a[href]").first();
/** Where it stands once it has opened: it grows a little while it does. */
const place = async (at: Locator): Promise<number> => {
  await expect(at).toHaveAttribute("data-ready", "");
  await at.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  return (await at.boundingBox())?.x ?? Number.NaN;
};
const button = (page: Page, name: string): Locator => card(page).getByRole("button", { name });

async function open(page: Page, lang: "en" | "ar" = "en", href = HREF): Promise<void> {
  await page.addInitScript(() => {
    const copied: string[] = [];
    Object.assign(window, { __copied: copied });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => void copied.push(text) },
    });
  });
  await page.goto("/");
  await openIn(page, lang);
  await page.evaluate(
    (json) => window.__satrain?.["doc"]?.setContent(json as never), // as-ok: a document
    {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Read " },
            link("the full ", href),
            {
              type: "text",
              text: "guide",
              marks: [{ type: "bold" }, { type: "link", attrs: { href, title: null } }],
            },
            { type: "text", text: " before the second day." },
          ],
        },
        { type: "paragraph", content: [{ type: "text", text: "Another line." }] },
      ],
    },
  );
  await expect(words(page)).toBeVisible();
}

for (const lang of ["en", "ar"] as const)
  test(`EC-LNK-05 a click on a link says where it goes, and the caret stays in the words (${lang})`, async ({
    page,
  }) => {
    await open(page, lang);
    await words(page).click();
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toContainText("example.com/guide");
    await expect(docSurface(page)).toBeFocused();
    const [a, c] = [await words(page).boundingBox(), await card(page).boundingBox()];
    expect(c?.y ?? 0).toBeGreaterThanOrEqual((a?.y ?? 0) + (a?.height ?? 0) - 1); // it covers no letter of the link
    // Writing on is writing on.
    await page.keyboard.type("x");
    await expect(card(page)).toHaveCount(0);
    await expect(docSurface(page).locator("a")).toContainText([/x/]);
  });

test("EC-LNK-05 Esc, a press on another line and a press outside put the card away; a second click brings it back", async ({
  page,
}) => {
  await open(page);
  const away = [
    () => page.keyboard.press("Escape"),
    () => docSurface(page).locator("p").nth(1).click(),
    () =>
      page
        .locator("h1")
        .first()
        .click({ position: { x: 2, y: 2 } }),
    () => page.keyboard.press("ArrowDown"),
  ];
  for (const put of away) {
    await words(page).click();
    await expect(card(page)).toBeVisible();
    await put();
    await expect(card(page)).toHaveCount(0);
    await page.waitForTimeout(500); // two clicks, not a double click
  }
});

test("EC-LNK-05 the card opens the link, and copies it", async ({ page, context }) => {
  await context.route("https://example.com/**", (route) => route.fulfill({ body: "guide" }));
  await open(page);
  await words(page).click();
  await button(page, "Copy link").click();
  await expect(button(page, "Link copied")).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __copied: string[] }).__copied)).toEqual(
    [HREF],
  );
  await expect(docSurface(page)).toBeFocused();
  const [tab] = await Promise.all([
    context.waitForEvent("page"),
    button(page, "Open link").click(),
  ]);
  expect(tab.url()).toBe(HREF);
});

test("EC-LNK-05 editing from the card: the field opens at the same corner and changes the whole link", async ({
  page,
}) => {
  await open(page);
  await words(page).click();
  const from = await place(card(page));
  await button(page, "Edit link").click();
  const field = page.getByRole("textbox", { name: "Link URL" });
  await expect(field).toBeFocused();
  await expect(card(page)).toHaveCount(0);
  const popover = page.locator(".satrain-popover:not([data-leaving])");
  expect(Math.abs((await place(popover)) - from)).toBeLessThan(1);
  await field.fill("https://example.com/new");
  await page.keyboard.press("Enter");
  // Both parts of it, the bold one too, and nothing beside them.
  const hrefs = await docSurface(page)
    .locator("a")
    .evaluateAll((all) => all.map((a) => [a.textContent, a.getAttribute("href")]));
  expect(new Set(hrefs.map(([, href]) => href))).toEqual(new Set(["https://example.com/new"]));
  expect(hrefs.map(([text]) => text).join("")).toBe("the full guide");
});

test("EC-LNK-05 with the keys alone a link can be opened too: from the field that edits it", async ({
  page,
  context,
}) => {
  await context.route("https://example.com/**", (route) => route.fulfill({ body: "guide" }));
  await open(page);
  await words(page).click();
  await page.keyboard.press("ArrowRight"); // the card goes, the caret stays in the link
  await expect(card(page)).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+k");
  const field = page.locator(".satrain-popover:not([data-leaving])");
  await expect(field.getByRole("textbox")).toHaveValue(HREF);
  await field.getByRole("button", { name: "Open link" }).focus();
  const [tab] = await Promise.all([context.waitForEvent("page"), page.keyboard.press("Enter")]);
  expect(tab.url()).toBe(HREF);
});

test("EC-LNK-03 the card shows a look-alike host as it is read, with the warning", async ({
  page,
}) => {
  await open(page, "en", "https://xn--pple-43d.com/");
  await words(page).click();
  await expect(card(page)).toContainText("аpple.com");
  await expect(card(page).getByRole("status")).toContainText("mixes alphabets");
});

test("EC-LNK-05 no card for words that are being marked, for a click with Mod, or where nobody can write", async ({
  page,
  context,
}) => {
  await context.route("https://example.com/**", (route) => route.fulfill({ body: "guide" }));
  await open(page);
  // On a letter: WebKit marks a space alone when that is what is clicked twice, and a space has no toolbar.
  await words(page).dblclick({ position: { x: 12, y: 10 } });
  await expect(page.locator(".satrain-bubble[data-ready]")).toBeVisible();
  await expect(card(page)).toHaveCount(0);
  const [tab] = await Promise.all([
    context.waitForEvent("page"),
    words(page).click({ modifiers: ["ControlOrMeta"] }),
  ]);
  await tab.close();
  await expect(card(page)).toHaveCount(0);
  await page.evaluate(() => window.__satrain?.["doc"]?.setMode("readOnly"));
  const read = page.locator(".satrain-prose a[href]").first();
  await read.evaluate((a) =>
    a.addEventListener("click", (e) => e.preventDefault(), { once: true }),
  );
  await read.click();
  await expect(card(page)).toHaveCount(0);
});
