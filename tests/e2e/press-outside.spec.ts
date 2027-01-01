import { expect, type Locator, type Page, test } from "@playwright/test";
import { settled } from "./helpers.ts";

/**
 * EC-OVL-20: one press beside a menu, a popover or a panel closes it, in the page too, and does what it would have done:
 * the caret stands where the press was. The button that opened it closes it and does not open it again. The lists that
 * follow what is typed (`/`, `@`, `:`) stay while the caret stays with them.
 */

const prose = (page: Page): Locator =>
  page.locator(".satrain-prose[contenteditable=true]:not(.satrain-prose *)").first();
/** Whatever can stand open: menus, popovers, panels. Bars that are simply there have no place in this list. */
const surface = (page: Page): Locator =>
  page.locator(
    ".satrain-menu:not([data-leaving]), .satrain-popover:not([data-leaving]), .satrain-db-picker:not([data-leaving] *)",
  );

/** A paragraph of the text that nothing covers, away from the block that is being worked on. */
async function clearLine(page: Page): Promise<{ id: string; x: number; y: number }> {
  const spot = await prose(page).evaluate((root) => {
    const caret = root.ownerDocument.defaultView?.getSelection()?.anchorNode ?? null;
    for (const p of [...root.querySelectorAll<HTMLElement>("p[data-id]")].reverse()) {
      if (!p.textContent || p.contains(caret)) continue;
      const words = p.ownerDocument.createRange();
      words.selectNodeContents(p);
      const box = words.getBoundingClientRect();
      const y = box.top + 10;
      for (const x of [box.left + Math.min(40, box.width / 2), box.right - 10])
        if (p === p.ownerDocument.elementFromPoint(x, y))
          return { id: p.dataset["id"] ?? "", x, y };
    }
    return null;
  });
  if (!spot) throw new Error("no line is clear");
  return spot;
}

/** The block the caret is in, when the keys go to the text. */
const caretBlock = (page: Page): Promise<string | null> =>
  page.evaluate(() => {
    const at = document.activeElement;
    if (!at?.matches(".satrain-prose[contenteditable=true]")) return null;
    const node = window.getSelection()?.anchorNode;
    const el = node instanceof Element ? node : node?.parentElement;
    return el?.closest<HTMLElement>("p[data-id]")?.dataset["id"] ?? null;
  });

async function selectWord(page: Page): Promise<void> {
  const words = prose(page).locator("> p").first();
  await words.dblclick({ position: { x: 8, y: 12 } });
  // On a touch screen the docked bar stands in for the one over the words.
  const bar = page.locator(".satrain-bubble[data-ready], .satrain-mobile-toolbar[data-ready]");
  await expect(bar.first()).toBeVisible();
  await settled(page);
}
const inBubble =
  (name: string | RegExp) =>
  (page: Page): Locator =>
    page.locator(".satrain-bubble").getByRole("button", { name });

interface Case {
  readonly name: string;
  readonly path: string;
  /** What has to be on the page for the button to be there. */
  readonly before?: (page: Page) => Promise<void>;
  /** The button (or chip) that opens it, or the keys that do. */
  readonly opener?: (page: Page) => Locator;
  readonly keys?: string;
}

const table = async (page: Page): Promise<void> => {
  await prose(page).locator("table td").first().hover();
  await expect(page.locator(".satrain-table-grip").first()).toBeVisible();
};
const cells = async (page: Page): Promise<void> => {
  const td = prose(page).locator("table td");
  await td.nth(0).dragTo(td.nth(1));
  await expect(page.locator(".satrain-table-tools[data-ready]")).toBeVisible();
  await settled(page);
};

const CASES: readonly Case[] = [
  {
    name: "block menu",
    path: "/",
    before: async (page) => {
      await prose(page).locator("> p").first().hover();
      await expect(page.locator(".satrain-grip").first()).toBeVisible();
    },
    opener: (page) => page.locator(".satrain-grip").first(),
  },
  { name: "turn into", path: "/", before: selectWord, opener: inBubble("Turn into") },
  { name: "alignment", path: "/", before: selectWord, opener: inBubble("Alignment") },
  { name: "colors", path: "/", before: selectWord, opener: inBubble("Colors") },
  { name: "more", path: "/", before: selectWord, opener: inBubble("More") },
  { name: "link", path: "/", before: selectWord, opener: inBubble("Link") },
  { name: "link by key", path: "/", before: selectWord, keys: "ControlOrMeta+k" },
  {
    name: "sign of a callout",
    path: "/look.html",
    opener: (page) => page.locator(".satrain-callout__icon").first(),
  },
  {
    name: "language of a code block",
    path: "/look.html",
    before: (page) => page.locator(".satrain-code pre").first().click(),
    opener: (page) => page.locator(".satrain-code__tools button").first(),
  },
  { name: "date", path: "/?due", opener: (page) => page.locator(".satrain-due").first() },
  {
    name: "row of a table",
    path: "/?table",
    before: table,
    opener: (page) => page.locator('.satrain-table-grip[data-axis="row"]').first(),
  },
  {
    name: "column of a table",
    path: "/?table",
    before: table,
    opener: (page) => page.locator('.satrain-table-grip[data-axis="column"]').first(),
  },
  {
    name: "color of cells",
    path: "/?table",
    before: cells,
    opener: (page) => page.locator(".satrain-table-tools [aria-haspopup=menu]").first(),
  },
  {
    name: "alignment of cells",
    path: "/?table",
    before: cells,
    opener: (page) => page.locator(".satrain-table-tools [aria-haspopup=menu]").nth(1),
  },
  ...["Filter", "Sort", "Group", "Fields", "More", "Add a view"].map(
    (name): Case => ({
      name: `${name} of a database`,
      path: "/database.html",
      opener: (page) => page.locator(".satrain-db").getByRole("button", { name }).first(),
    }),
  ),
  {
    name: "column of a database",
    path: "/database.html",
    before: (page) => page.getByRole("columnheader", { name: /Status/ }).hover(),
    opener: (page) =>
      page
        .getByRole("columnheader", { name: /Status/ })
        .getByRole("button", { name: "Column menu" }),
  },
  {
    name: "row of a database",
    path: "/database.html",
    before: (page) => page.locator("[data-cell='1:0']").hover(),
    opener: (page) => page.getByRole("button", { name: "Row actions" }).nth(1),
  },
  { name: "comment", path: "/collab.html?none", before: selectWord, keys: "ControlOrMeta+Alt+m" },
  { name: "AI", path: "/ai.html", before: selectWord, keys: "ControlOrMeta+j" },
  { name: "agent", path: "/ai.html", before: selectWord, keys: "ControlOrMeta+Shift+j" },
];

async function start(page: Page, at: Case): Promise<void> {
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto(at.path);
  await expect(prose(page)).toBeVisible();
  await prose(page).locator("> p").first().click(); // somebody writes here
  await at.before?.(page);
}
const open = async (page: Page, at: Case): Promise<void> => {
  if (at.keys) await page.keyboard.press(at.keys);
  else await at.opener?.(page).click();
  await expect(surface(page)).toHaveCount(1);
  await settled(page);
};

for (const at of CASES) {
  test(`EC-OVL-20 ${at.name}: a press on another line closes it and puts the caret there`, async ({
    page,
  }) => {
    await start(page, at);
    await open(page, at);
    const line = await clearLine(page);
    await page.mouse.click(line.x, line.y);
    await expect(surface(page)).toHaveCount(0);
    await expect.poll(() => caretBlock(page)).toBe(line.id);
    // Nothing takes the keys away again, and nothing comes back.
    await page.waitForTimeout(250);
    await expect(surface(page)).toHaveCount(0);
    expect(await caretBlock(page)).toBe(line.id);
    await page.keyboard.type("Q!");
    await expect(prose(page).locator(`[data-id="${line.id}"]`)).toContainText("Q!");
  });
  const { opener } = at;
  if (!opener) continue;
  test(`EC-OVL-20 ${at.name}: its own button closes it, and opens it again only when pressed again`, async ({
    page,
  }) => {
    await start(page, at);
    await open(page, at);
    await opener(page).click();
    await expect(surface(page)).toHaveCount(0);
    await page.waitForTimeout(250);
    await expect(surface(page)).toHaveCount(0);
    // The keys are not lost: they belong to the text or to the button.
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(false);
    await at.before?.(page);
    await open(page, at);
  });
}

test.describe("one press does the thing", () => {
  const openGrip = async (page: Page): Promise<void> => {
    // From elsewhere, as a hand comes: on a page of one line this is the very point that was pressed before the typing,
    // and a mouse that has not moved since brings no handle (Safari reports such moves while one types, EC-HND-12).
    await page.mouse.move(2, 2);
    await prose(page).locator("> p").first().hover();
    await page.locator(".satrain-grip").first().click();
    await expect(surface(page)).toHaveCount(1);
    await settled(page);
  };

  test("EC-OVL-20 a press on another button closes the menu and opens the other one", async ({
    page,
  }) => {
    await page.goto("/?toolbar");
    await prose(page).locator("> p").first().click();
    const colors = page.getByRole("button", { name: "Text color" }).first();
    await colors.click();
    await expect(surface(page)).toHaveCount(1);
    await page.getByRole("button", { name: "Highlight color" }).first().click();
    await expect(surface(page)).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Highlight color" }).first()).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    await expect(colors).not.toHaveAttribute("aria-expanded", "true");
  });

  test("EC-OVL-20 a press on a check box ticks it and closes the menu", async ({ page }) => {
    await page.goto("/look.html");
    const box = prose(page).locator("li input[type=checkbox]").first();
    await box.scrollIntoViewIfNeeded();
    const was = await box.isChecked();
    await prose(page).locator("li:has(input[type=checkbox]) p").first().hover();
    await page.locator(".satrain-grip").first().click();
    await expect(surface(page)).toHaveCount(1);
    await settled(page);
    await box.click();
    await expect(surface(page)).toHaveCount(0);
    expect(await box.isChecked()).toBe(!was);
  });

  test("EC-OVL-20 a press in its submenu, or in a panel it opened, closes nothing before it is used", async ({
    page,
  }) => {
    await page.goto("/database.html");
    await page.locator(".satrain-db").getByRole("button", { name: "Filter" }).first().click();
    await page.getByRole("menuitem", { name: "Status" }).click();
    const panel = page.locator(".satrain-popover:not([data-leaving])");
    await expect(panel).toHaveCount(1);
    const choice = panel.locator("[aria-haspopup=menu], .satrain-db-choice").first();
    await choice.click();
    const list = page.locator(".satrain-menu:not([data-leaving])").getByRole("menuitemradio");
    await expect(list).not.toHaveCount(0);
    await list.last().click();
    await expect(list).toHaveCount(0);
    await expect(panel).toHaveCount(1);
    // Esc takes one layer at a time; a press in the text takes them all.
    await choice.click();
    await expect(list).not.toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(panel).toHaveCount(1);
    await choice.click();
    await expect(list).not.toHaveCount(0);
    const line = await clearLine(page);
    await page.mouse.click(line.x, line.y);
    await expect(surface(page)).toHaveCount(0);
    await expect.poll(() => caretBlock(page)).toBe(line.id);
  });

  test("EC-OVL-20 the lists that follow what is typed stay while the caret stays with them", async ({
    page,
  }) => {
    await page.goto("/look.html");
    await prose(page).locator("> p").first().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/he");
    await expect(surface(page)).toHaveCount(1);
    await settled(page);
    const typed = prose(page).locator("p", { hasText: "/he" }).last();
    await typed.click({ position: { x: 22, y: 12 } }); // still in the words
    await expect(surface(page)).toHaveCount(1);
    const line = await clearLine(page);
    await page.mouse.click(line.x, line.y);
    await expect(surface(page)).toHaveCount(0);
  });

  test("EC-OVL-20 two editors on one page: a press in the other one closes it", async ({
    page,
  }) => {
    await page.goto("/collab.html");
    const other = page.locator(".satrain-prose[contenteditable=true]").nth(1);
    await openGrip(page);
    await other.locator("p").first().click();
    await expect(surface(page)).toHaveCount(0);
    await expect(other).toBeFocused();
  });

  test("EC-OVL-20 in a shadow tree and in the element", async ({ page }) => {
    for (const path of ["/shadow.html?toolbar", "/element.html"]) {
      await page.goto(path);
      await prose(page).locator("> p").last().click();
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await page.keyboard.type("One more line, a good way down.");
      for (let i = 0; i < 9; i += 1) await page.keyboard.press("Enter");
      await page.keyboard.type("The last line.");
      await openGrip(page);
      const last = prose(page).locator("> p").last();
      await last.click({ position: { x: 30, y: 10 } });
      await expect(surface(page)).toHaveCount(0);
      await page.keyboard.type("Q!");
      await expect(last).toContainText("Q!");
    }
  });
});

test.describe("a finger", () => {
  test.use({ hasTouch: true, viewport: { width: 1100, height: 800 } });

  test("EC-OVL-20 a tap beside a menu closes it and puts the caret there; a scroll leaves it", async ({
    page,
    browserName,
  }) => {
    await page.goto("/?toolbar");
    await prose(page).locator("> p").first().tap();
    await page.getByRole("button", { name: "Text color" }).first().tap();
    await expect(surface(page)).toHaveCount(1);
    await settled(page);
    if (browserName === "chromium") {
      // Only Chromium can be told to scroll by finger.
      const cdp = await page.context().newCDPSession(page);
      const at = await clearLine(page);
      const send = (type: "touchStart" | "touchMove" | "touchEnd", y: number): Promise<unknown> =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: type === "touchEnd" ? [] : [{ x: at.x, y }],
        });
      await send("touchStart", at.y);
      for (let i = 1; i <= 8; i += 1) await send("touchMove", at.y - i * 5);
      await send("touchEnd", at.y - 40);
      // The page glides on for a moment: a line that still moves cannot be aimed at.
      let was = -1;
      await expect
        .poll(async () => {
          const before = was;
          was = await page.evaluate(() => window.scrollY);
          return was === before;
        })
        .toBe(true);
      await expect(surface(page)).toHaveCount(1);
    }
    const line = await clearLine(page);
    await page.touchscreen.tap(line.x, line.y);
    await expect(surface(page)).toHaveCount(0);
    await expect.poll(() => caretBlock(page)).toBe(line.id);
  });
});

test.describe("the button of a surface that keys opened", () => {
  for (const at of [
    { name: "link", path: "/look.html", keys: "ControlOrMeta+k", button: /link/i },
    { name: "link, toolbar", path: "/?toolbar", keys: "ControlOrMeta+k", button: /link/i },
    { name: "AI", path: "/ai.html", keys: "ControlOrMeta+j", button: /AI/ },
  ])
    test(`EC-OVL-20 ${at.name}: closes it, and opens it again only when pressed again`, async ({
      page,
    }) => {
      await page.goto(at.path);
      await selectWord(page);
      await page.keyboard.press(at.keys);
      await expect(surface(page)).toHaveCount(1);
      await settled(page);
      const button = page
        .locator(".satrain-bubble, .satrain-toolbar")
        .getByRole("button", { name: at.button })
        .first();
      await button.click();
      await expect(surface(page)).toHaveCount(0);
      await page.waitForTimeout(250);
      await expect(surface(page)).toHaveCount(0);
      await button.click();
      await expect(surface(page)).toHaveCount(1);
    });

  test("EC-OVL-20 the button of AI closes the question and the answer it led to", async ({
    page,
  }) => {
    await page.goto("/ai.html");
    const button = page.locator(".satrain-toolbar").getByRole("button", { name: /AI/ });
    await prose(page)
      .locator("> p")
      .first()
      .dblclick({ position: { x: 20, y: 12 } });
    await button.click();
    const ask = page.locator(".satrain-ai textarea");
    await ask.fill("Make it");
    await button.click();
    await expect(surface(page)).toHaveCount(0);
    await page.waitForTimeout(250);
    await expect(surface(page)).toHaveCount(0);
    await button.click();
    await expect(ask).toHaveValue("Make it");
  });
});

test.describe("somebody else writes while a finger is down", () => {
  test.use({ hasTouch: true, viewport: { width: 1100, height: 900 } });

  test("EC-OVL-20 the tap still closes the panel that moved", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium takes a finger that rests");
    await page.goto("/collab.html");
    await selectWord(page);
    await page.keyboard.press("ControlOrMeta+k");
    await expect(surface(page)).toHaveCount(1);
    await settled(page);
    const title = await prose(page).locator("h1").first().boundingBox();
    if (!title) throw new Error("no title");
    const cdp = await page.context().newCDPSession(page);
    const point = { x: title.x + 20, y: title.y + title.height / 2 };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    // The other person makes the title longer: the words and the panel beside them move down.
    await page.evaluate(() => {
      const other = document.querySelectorAll<HTMLElement>(
        ".satrain-prose[contenteditable=true]",
      )[1];
      const view = (
        other as unknown as {
          editor: { commands: { insertContentAt(n: number, t: string): void } };
        }
      ).editor;
      view.commands.insertContentAt(
        1,
        "A long title that takes more than one line of the page, ".repeat(3),
      );
    });
    await page.waitForTimeout(300);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(surface(page)).toHaveCount(0);
  });
});

test.describe("what was typed in a panel", () => {
  const away = async (page: Page): Promise<void> => {
    // A panel that still grows would lie over the line picked here by the time of the press.
    await settled(page);
    // On a short page the panel lies over every line: then the title is where somebody would press.
    const line = await clearLine(page).catch(() => null);
    const title = await prose(page).locator("h1").first().boundingBox();
    const spot = line ?? (title && { x: title.x + 20, y: title.y + title.height / 2 });
    if (!spot) throw new Error("nowhere to press");
    await page.mouse.click(spot.x, spot.y);
    await expect(surface(page)).toHaveCount(0);
  };

  test("EC-OVL-21 a link: there again after a press beside it and after Esc, gone when it is used", async ({
    page,
  }) => {
    await page.goto("/look.html");
    await selectWord(page);
    await page.keyboard.press("ControlOrMeta+k");
    const field = surface(page).locator("input").first();
    await field.fill("https://half");
    await away(page);
    await expect(prose(page).locator("a[href*='half']")).toHaveCount(0);
    await selectWord(page);
    await page.keyboard.press("ControlOrMeta+k");
    await expect(field).toHaveValue("https://half");
    await page.keyboard.press("Escape");
    await expect(surface(page)).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+k");
    await expect(field).toHaveValue("https://half");
    await field.fill("https://half.example");
    await page.keyboard.press("Enter");
    await expect(prose(page).locator("a[href*='half.example']")).toHaveCount(1);
    await prose(page)
      .locator("> p")
      .nth(1)
      .dblclick({ position: { x: 20, y: 12 } });
    await page.keyboard.press("ControlOrMeta+k");
    await expect(field).toHaveValue("");
  });

  test("EC-OVL-21 an address to embed", async ({ page }) => {
    await page.goto("/look.html");
    const ask = async (): Promise<void> => {
      await prose(page).locator("> p").first().click();
      await page.keyboard.press("End");
      await page.keyboard.press("Enter");
      await page.keyboard.type("/embed");
      await page.getByRole("option", { name: "Embed", exact: true }).click();
    };
    const field = page.locator("#satrain-url-prompt");
    await ask();
    await field.fill("video.example/w");
    await away(page);
    await ask();
    await expect(field).toHaveValue("video.example/w");
  });

  test("EC-OVL-21 a comment and a question to AI", async ({ page }) => {
    await page.goto("/collab.html?none");
    await selectWord(page);
    await page.keyboard.press("ControlOrMeta+Alt+m");
    const words = surface(page).locator("textarea, [contenteditable=true]").first();
    await words.fill("Half a thought");
    await away(page);
    await selectWord(page);
    await page.keyboard.press("ControlOrMeta+Alt+m");
    await expect(words).toContainText("Half a thought");

    await page.goto("/ai.html");
    await selectWord(page);
    await page.keyboard.press("ControlOrMeta+j");
    const ask = page.locator(".satrain-ai textarea");
    await ask.fill("Make it");
    await away(page);
    await page.keyboard.press("ControlOrMeta+j");
    await expect(ask).toHaveValue("Make it");
    await page.keyboard.press("Escape");
    await expect(surface(page)).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+j");
    await expect(ask).toHaveValue("Make it");
    await ask.fill("");
    await page.keyboard.press("Escape");
    await page.keyboard.press("ControlOrMeta+j");
    await expect(ask).toHaveValue("");
  });

  test("EC-OVL-21 an answer of AI is kept by a press in the text, and dropped by Discard", async ({
    page,
  }) => {
    await page.goto("/ai.html");
    await selectWord(page);
    await page.keyboard.press("ControlOrMeta+j");
    await page.getByRole("option", { name: "Rewrite" }).click();
    const answer = page.locator(".satrain-ai-result");
    await expect(answer).toHaveAttribute("data-status", "done");
    await away(page);
    await page.keyboard.press("ControlOrMeta+j");
    await expect(answer).toHaveAttribute("data-status", "done");
    await answer.getByRole("button", { name: "Discard" }).click();
    await page.keyboard.press("ControlOrMeta+j");
    await expect(page.getByRole("option").first()).toBeVisible();
  });

  test("EC-OVL-21 a new property of a database", async ({ page }) => {
    await page.goto("/database.html");
    const head = page.getByRole("columnheader", { name: /Status/ });
    const edit = async (): Promise<void> => {
      await head.hover();
      await head.getByRole("button", { name: "Column menu" }).click();
      await page.getByRole("menuitem", { name: /Edit/ }).first().click();
    };
    await edit();
    const name = surface(page).locator("input").first();
    await name.fill("Stage of w");
    await away(page);
    await expect(head).toHaveCount(1);
    await edit();
    await expect(name).toHaveValue("Stage of w");
    await surface(page).getByRole("button", { name: "Cancel" }).click();
    await edit();
    await expect(name).toHaveValue("Status");
  });
});
