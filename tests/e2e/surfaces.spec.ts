import { expect, type Page, test } from "@playwright/test";
import { docSurface, openIn, pick, settled } from "./helpers.ts";

/** The floating surfaces on a wide screen: what they say, where they stand and what they leave in sight. */

const PICTURE =
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="teal"/></svg>';

async function open(page: Page, lang: "en" | "ar" = "en", path = "/"): Promise<void> {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.route("https://pictures.example/**", (route) =>
    route.fulfill({ contentType: "image/svg+xml", body: PICTURE }),
  );
  await page.goto(path);
  await openIn(page, lang);
  await expect(docSurface(page)).toBeVisible();
}

/** An empty line at the end, with the caret in it. */
async function lastLine(page: Page): Promise<void> {
  await docSurface(page).getByText("The end.").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
}

test("EC-OVL-04 the @ menu names its groups and its days, and a name in the other script stands with the rest", async ({
  page,
}) => {
  await open(page);
  await lastLine(page);
  await page.keyboard.type("@");
  const menu = page.locator(".satrain-slash[data-ready]");
  await expect(menu.getByRole("option", { name: /ليلى/ })).toBeVisible();
  await expect(menu.locator(".satrain-menu-heading")).toHaveText(["Dates", "People", "Pages"]);
  await expect(menu.getByRole("option").first()).toHaveText(/^Today/);
  await expect(menu).not.toContainText(/[\u{1F300}-\u{1FAFF}]|\buser\b|\bpage\b/u);
  // Where the letters begin, not the box: an Arabic name in an English menu starts at the same edge as the others.
  const starts = await menu.locator("[role=option] .satrain-menu-label").evaluateAll((els) =>
    els.map((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return Math.round(range.getBoundingClientRect().left);
    }),
  );
  expect(new Set(starts).size).toBe(1);
});

test("EC-PAL-05 the palette's backdrop darkens the page in the dark theme too", async ({
  page,
}) => {
  await open(page);
  await pick(page, "Theme", "dark");
  await docSurface(page).locator("p").first().click();
  await page.keyboard.press("ControlOrMeta+Alt+k");
  const backdrop = page.locator(".satrain-modal-backdrop");
  await expect(backdrop).toBeVisible();
  await settled(page);
  const color = await backdrop.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(color).toMatch(/^rgba\(0, 0, 0/);
  // One surface: the field is not a band of its own.
  const field = page.locator(".satrain-palette-input");
  expect(await field.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
    "rgba(0, 0, 0, 0)",
  );
});

for (const lang of ["en", "ar"] as const) {
  test(`EC-MED-22 a selected picture asks for a caption, and its resize handle is on the picture ${lang}`, async ({
    page,
  }) => {
    await open(page, lang);
    await page.evaluate(() => {
      const e = window.__satrain?.["doc"];
      const first = e?.blocks.list()[1];
      if (first)
        e?.blocks.insert(
          { type: "image", attrs: { src: "https://pictures.example/a.svg", alt: "A" } },
          { after: first.id },
        );
    });
    const figure = docSurface(page).locator(".satrain-figure").first();
    await figure.locator("img").click();
    const handle = page.locator(".satrain-media-handle[data-side=end][data-ready]");
    await expect(handle).toBeVisible();
    const caption = figure.locator(".satrain-media__caption");
    expect(await caption.evaluate((el) => getComputedStyle(el, "::before").content)).toContain(
      lang === "ar" ? "تعليق" : "Add a caption",
    );
    // The outline is the picture's; the caption is outside it.
    expect(await figure.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("none");
    expect(
      await figure
        .locator(".satrain-media__frame")
        .evaluate((el) => getComputedStyle(el).outlineStyle),
    ).toBe("solid");
    const frame = await figure.locator(".satrain-media__frame").boundingBox();
    const h = await handle.boundingBox();
    if (!frame || !h) throw new Error("no box");
    expect(Math.abs(h.y + h.height / 2 - (frame.y + frame.height / 2))).toBeLessThanOrEqual(12);
    const side = lang === "ar" ? frame.x : frame.x + frame.width;
    expect(Math.abs(h.x + h.width / 2 - side)).toBeLessThanOrEqual(12);
  });
}

test("EC-TBL-12 the table tools step aside while words are typed and are back with the pointer", async ({
  page,
}) => {
  await open(page, "en", "/?table");
  const cell = docSurface(page).locator("td").first();
  await cell.click();
  const tools = page.getByRole("button", { name: "Cell options" });
  await expect(tools).toBeVisible();
  await page.keyboard.type("abc");
  await expect(tools).toHaveCount(0);
  await cell.hover();
  const box = await cell.boundingBox();
  if (box) await page.mouse.move(box.x + 5, box.y + 5);
  await expect(tools).toBeVisible();
});

test("EC-CHT-01 a message starts at the composer's own edge, however wide it is", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 800 });
  await page.goto("/chat.html");
  const box = page.locator(".satrain-chat").first();
  const words = box.locator("[contenteditable=true]");
  await words.click();
  await page.keyboard.type("hello");
  const at = await words.locator("p").boundingBox();
  // One row: the button that adds a file at the very edge, and the words right after it.
  const edge = await box.boundingBox();
  const add = await box.getByRole("button", { name: "Attach files" }).boundingBox();
  if (!at || !edge || !add) throw new Error("no box");
  expect(add.x - edge.x).toBeLessThan(12);
  expect(at.x - (add.x + add.width)).toBeGreaterThanOrEqual(0);
  expect(at.x - (add.x + add.width)).toBeLessThan(16);
});

test("find: nothing on the page moves for it, the match is never under it, and closing leaves the match selected without a toolbar", async ({
  page,
}) => {
  await page.goto("/look.html");
  const p = page.locator(".satrain-prose > p").first();
  await p.click();
  const before = await p.boundingBox();
  await page.keyboard.press("ControlOrMeta+f");
  const find = page.locator(".satrain-find:not([data-leaving])");
  await expect(find.getByRole("searchbox")).toBeFocused();
  expect(await p.boundingBox()).toEqual(before);
  await expect(find.locator(".satrain-find-count")).toHaveText(""); // nothing was asked yet
  await find.getByRole("searchbox").fill("the");
  await expect(find).toContainText(/\d+ of \d+/);
  for (let i = 0; i < 24; i++) {
    await page.keyboard.press("Enter");
    const hit = await page.locator(".satrain-search-current").first().boundingBox();
    const bar = await find.boundingBox();
    if (!hit || !bar) throw new Error("no layout");
    const under =
      hit.x < bar.x + bar.width &&
      hit.x + hit.width > bar.x &&
      hit.y < bar.y + bar.height &&
      hit.y + hit.height > bar.y;
    expect(under).toBe(false);
    expect(hit.y).toBeGreaterThanOrEqual(0);
  }
  await page.keyboard.press("Escape");
  await expect(find).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => getSelection()?.toString().toLowerCase()))
    .toBe("the");
  await page.waitForTimeout(400);
  await expect(page.locator(".satrain-bubble")).toHaveCount(0);
  // Chosen by hand, the same kind of words have their toolbar.
  await page.keyboard.press("Shift+ArrowRight");
  await expect(page.locator(".satrain-bubble")).toBeVisible();
});

test("link: the words stay marked while the address is typed, and field and button share a line", async ({
  page,
}) => {
  await page.goto("/look.html");
  await page
    .locator(".satrain-prose > p")
    .first()
    .dblclick({ position: { x: 80, y: 12 } });
  await page.keyboard.press("ControlOrMeta+k");
  const form = page.locator(".satrain-link");
  await expect(form.getByRole("textbox")).toBeFocused();
  const held = () => page.evaluate(() => [...CSS.highlights.keys()].includes("satrain-held"));
  expect(await held()).toBe(true);
  await settled(page);
  const field = await form.getByRole("textbox").boundingBox();
  const button = await form.getByRole("button").first().boundingBox();
  expect(Math.abs((field?.y ?? 0) - (button?.y ?? 9))).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect.poll(held).toBe(false);
});

test("a tooltip names what is under the pointer, also the very first one of the page", async ({
  page,
}) => {
  await page.goto("/look.html");
  await page
    .locator(".satrain-prose > p")
    .first()
    .dblclick({ position: { x: 80, y: 12 } });
  const bar = page.locator(".satrain-bubble[data-ready]");
  await expect(bar).toBeVisible();
  await settled(page);
  // On to the next control before the first name had the time to come.
  await bar.locator('[data-tip="Bold"]').hover();
  await bar.locator('[data-tip="Italic"]').hover();
  await expect(page.locator(".satrain-tooltip[data-ready]")).toContainText("Italic");
});

test("the palette fades as it was, and offers each command once", async ({ page }) => {
  await page.goto("/look.html");
  await page.locator(".satrain-prose > p").first().click();
  await page.keyboard.press("ControlOrMeta+Alt+k");
  const palette = page.locator(".satrain-modal-backdrop:not([data-leaving])");
  await expect(palette.getByRole("combobox")).toBeFocused();
  const names = await palette
    .getByRole("option")
    .evaluateAll((els) => els.map((el) => el.textContent?.trim() ?? ""));
  expect(names.length).toBeGreaterThan(10);
  expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  await settled(page);
  const inPicture = await page.locator("body").evaluate(async (body) => {
    body.ownerDocument.activeElement?.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    for (let i = 0; i < 10; i++) {
      const modal = body.querySelector("[data-leaving] .satrain-modal");
      if (modal) return [getComputedStyle(modal).opacity, getComputedStyle(modal).animationName];
      await new Promise((r) => requestAnimationFrame(r));
    }
    return null;
  });
  expect(inPicture).toEqual(["1", "none"]);
});

test("EC-OVL-23 the tools of a picture and of selected cells stand in one row", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/look.html");
  const oneRow = async (selector: string): Promise<void> => {
    const bar = page.locator(`${selector}[data-ready]`);
    await expect(bar).toBeVisible();
    await settled(page);
    const middles = await bar
      .locator(".satrain-btn")
      .evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect()).map((r) => Math.round(r.top + r.height / 2)),
      );
    expect(middles.length).toBeGreaterThan(4);
    expect(new Set(middles).size).toBe(1);
  };
  await page.locator("figure img").first().click();
  await oneRow(".satrain-media-tools");
  const cells = page.locator("table td");
  await cells.nth(0).dragTo(cells.nth(1));
  await oneRow(".satrain-table-tools");
});

for (const lang of ["en", "ar"] as const) {
  test(`EC-TBL-36 the handle of a cell never covers its words, also where they end the cell (${lang})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.goto(`/look.html?lang=${lang}`);
    const cells = page.locator("table td");
    const handle = page.locator(".satrain-table-cell");
    for (const i of [0, 1, 2]) {
      await cells.nth(i).click();
      await expect(handle).toBeVisible();
      await settled(page);
      const at = await handle.boundingBox();
      const words = await cells.nth(i).evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el.querySelector("p") ?? el);
        const r = [...range.getClientRects()].at(-1);
        return r ? { left: r.left, right: r.right } : null;
      });
      const cell = await cells.nth(i).boundingBox();
      if (!at || !words || !cell) throw new Error("no box");
      expect(at.x).toBeGreaterThanOrEqual(cell.x);
      expect(at.x + at.width).toBeLessThanOrEqual(cell.x + cell.width);
      expect(at.x + at.width <= words.left || at.x >= words.right).toBe(true);
    }
  });
}

test("EC-OVL-24 a menu marks its row in the frame it is drawn in: going a level down, back, and to a choice made before", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/look.html");
  /** The rows that were marked, frame by frame, each time another menu or another row was seen. */
  const watch = (): Promise<void> =>
    page.evaluate(() => {
      const seen: string[] = [];
      let last = "";
      Object.assign(window, { __marked: seen });
      const look = (): void => {
        const rows = document.getElementsByClassName("satrain-menu-item");
        // Each level stands beside the one before it: the last one that marks a row is the one in use. A level that was
        // left fades out as a picture of itself and is not in use any more.
        const row = [...rows].findLast(
          (el) => el.getAttribute("data-highlighted") === "true" && !el.closest("[data-leaving]"),
        );
        const now = row?.textContent ?? last;
        if (last !== now) seen.push(now);
        last = now;
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
  const marked = (): Promise<string[]> =>
    page.evaluate(() => (window as unknown as { __marked: string[] }).__marked.splice(0));
  await page.locator(".ProseMirror > p").first().hover();
  await page.locator(".satrain-grip").first().click();
  const menu = page.locator(".satrain-menu[data-ready]");
  await expect(menu).toBeVisible();
  await page.mouse.move(900, 700); // the pointer marks rows too: away from them
  await page.keyboard.press("Home");
  await watch();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Home");
  await page.waitForTimeout(100);
  await marked();
  await page.keyboard.press("Enter");
  await expect(menu.getByText("Heading 1")).toBeVisible();
  await page.waitForTimeout(100);
  expect(await marked()).toEqual(["Text"]);
  await page.keyboard.press("Escape");
  await expect(menu.getByText("Duplicate")).toBeVisible();
  await page.waitForTimeout(100);
  expect(await marked()).toEqual(["Turn into"]);
});

test("EC-OVL-25 a surface grows where it stands: on no frame is it more than a few px from its place", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/look.html");
  /** How far the middle of `name` was from where it came to stand, on every frame that it was seen on. */
  const strayed = async (name: string, act: () => Promise<void>): Promise<number> => {
    await page.evaluate((wanted) => {
      const at: { x: number; y: number }[] = [];
      Object.assign(window, { __at: at, __look: true });
      const look = (): void => {
        const el = document.getElementsByClassName(wanted).item(0);
        if (el && Number(getComputedStyle(el).opacity) > 0.02) {
          const r = el.getBoundingClientRect();
          at.push({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
        }
        if ((window as unknown as { __look: boolean }).__look) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }, name);
    await act();
    await expect(page.locator(`.${name}`).first()).toBeVisible();
    await page.waitForTimeout(400);
    return page.evaluate(() => {
      const w = window as unknown as { __at: { x: number; y: number }[]; __look: boolean };
      w.__look = false;
      const end = w.__at.at(-1) ?? { x: 0, y: 0 };
      return Math.max(...w.__at.map((p) => Math.hypot(p.x - end.x, p.y - end.y)));
    });
  };
  const cell = page.locator("table td").nth(4);
  await cell.scrollIntoViewIfNeeded();
  expect(await strayed("satrain-table-cell", () => cell.click())).toBeLessThan(2);
  const picture = page.locator("figure img").first();
  expect(await strayed("satrain-media-tools", () => picture.click())).toBeLessThan(7);
  const line = page.locator(".ProseMirror > p").last();
  await line.click({ position: { x: 90, y: 10 } });
  await expect(page.locator(".satrain-bubble")).toHaveCount(0); // the picture's own is one too
  await page.waitForTimeout(600); // the next press is not a third one
  expect(
    await strayed("satrain-bubble", () => line.dblclick({ position: { x: 14, y: 10 } })),
  ).toBeLessThan(7);
});

test("EC-OVL-26 a page changes its theme in one frame: no words that fade behind the rest", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/");
  await expect(page.locator(".satrain-prose nav a").first()).toBeVisible();
  const colors = (act: () => Promise<unknown>): Promise<string[]> =>
    page
      .evaluate(() => {
        const seen: string[] = [];
        Object.assign(window, { __colors: seen });
        const link = document
          .getElementsByClassName("satrain-prose")
          .item(0)
          ?.getElementsByTagName("a");
        const until = performance.now() + 700;
        const look = (now: number): void => {
          const el = [...(link ?? [])].find((a) => a.closest("nav"));
          const color = el ? getComputedStyle(el).color : "";
          if (seen.at(-1) !== color) seen.push(color);
          if (now < until) requestAnimationFrame(look);
        };
        look(0); // the color it has now
      })
      .then(act)
      .then(() => page.waitForTimeout(750))
      .then(() => page.evaluate(() => (window as unknown as { __colors: string[] }).__colors));
  expect(await colors(() => pick(page, "Theme", "dark"))).toHaveLength(2);
  await pick(page, "Theme", "system");
  await page.emulateMedia({ colorScheme: "light" });
  expect(await colors(() => page.emulateMedia({ colorScheme: "dark" }))).toHaveLength(2);
});

/** The text of `look.html`: every kind of block once, the editor with no option set. */
const sample = (page: Page) => page.locator(".satrain-prose[contenteditable=true]").first();

for (const theme of ["light", "dark"] as const) {
  test(`EC-HND-08 the buttons beside a block are soft squares, held down too, ${theme}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1200, height: 900 });
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/look.html");
    await sample(page).locator("> p").first().hover();
    const buttons = page.locator(".satrain-handle[data-ready] .satrain-btn");
    await expect(buttons).toHaveCount(2);
    await buttons.last().click();
    await expect(buttons.last()).toHaveAttribute("aria-expanded", "true");
    for (const button of await buttons.all()) {
      const { width, height, corner } = await button.evaluate((el) => ({
        width: el.clientWidth,
        height: el.clientHeight,
        corner: Number.parseFloat(getComputedStyle(el).borderStartStartRadius),
      }));
      expect(width).toBe(height);
      // A half of the side would be a circle, on a longer button a pill.
      expect(corner).toBeLessThanOrEqual(height / 3);
      expect(corner).toBeGreaterThanOrEqual(4);
    }
  });
}

test("EC-SEL-31 a selected block has one even tint, and one with a color of its own keeps it in a frame", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/look.html");
  await sample(page).locator("> p").first().click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift+ArrowDown");
  const colors = (selector: string) =>
    sample(page)
      .locator(selector)
      .first()
      .evaluate((el) => {
        const style = getComputedStyle(el);
        const color = /(?:rgb|color)\([^)]*\)/;
        return {
          inside: color.exec(style.backgroundImage)?.[0] ?? null,
          ring: color.exec(style.boxShadow)?.[0] ?? null,
        };
      });
  const plain = await colors("> p.satrain-block-selected");
  expect(plain.inside).not.toBeNull();
  expect(plain.inside).toBe(plain.ring);
  for (let i = 0; i < 12; i++) await page.keyboard.press("Shift+ArrowDown");
  const callout = await colors(".satrain-callout.satrain-block-selected");
  expect(callout.inside).toBeNull();
  expect(callout.ring).toBeNull();
  await expect(sample(page).locator(".satrain-callout.satrain-block-selected").first()).toHaveCSS(
    "outline-style",
    "solid",
  );
});

test("EC-OVL-28 a panel that a menu led to gives the focus back to the button of that menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/database.html");
  const filter = page.locator(".satrain-db").first().getByRole("button", { name: "Filter" });
  await filter.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("menuitem", { name: "Status" }).press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // The row that was pressed is gone: with the focus on nothing, the next key would do nothing.
  await expect(filter).toBeFocused();
});

test("EC-MRK-13 color is quiet: the words of an option, a warning and a colored box have the page's ink", async ({
  page,
}) => {
  const ink = (sel: string): Promise<readonly string[]> =>
    page
      .locator(sel)
      .first()
      .evaluate((el) => {
        const style = getComputedStyle(el);
        const root = el.closest<HTMLElement>(".satrain-root") ?? el;
        return [style.color, getComputedStyle(root).color, style.borderTopWidth];
      });
  await page.goto("/database.html");
  await expect(page.locator(".satrain-db-chip").first()).toBeVisible();
  const [word, own] = await ink(".satrain-db-cell .satrain-db-chip");
  expect(word).toBe(own);
  // The word stands on the line of the date beside it.
  const lines = await page
    .locator(".satrain-db-cell .satrain-db-chip")
    .first()
    .evaluate((el) => getComputedStyle(el).verticalAlign);
  expect(lines).toBe("baseline");
  await page.goto("/");
  await expect(docSurface(page)).toBeVisible();
  await page.evaluate(() => {
    const text = [{ type: "text", text: "Words in a box" }];
    window.__satrain?.["doc"]?.setContent({
      type: "doc",
      content: [
        {
          type: "callout",
          attrs: { variant: "custom", color: "orange" },
          content: [{ type: "paragraph", content: text }],
        },
      ],
    } as never);
  });
  const [box, page0] = await ink(".pg-doc .satrain-callout[data-color] p");
  expect(box).toBe(page0);
});
