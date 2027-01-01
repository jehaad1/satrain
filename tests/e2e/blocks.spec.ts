import { expect, type Locator, type Page, test } from "@playwright/test";
import { caretAtEnd, docSurface, openIn, settled } from "./helpers.ts";

const surface = (page: Page): Locator => docSurface(page);
/** A block's own text element (never the table-of-contents entry that repeats a heading). */
const blockText = (page: Page, text: string): Locator =>
  surface(page)
    .locator("p, h1, h2, h3, h4, .satrain-toggle__summary")
    .filter({ hasText: new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) })
    .first();
const order = async (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const children: string[] = [];
    window.__satrain?.["doc"]?.tiptap.state.doc.forEach((n) => {
      children.push(n.textContent);
    });
    return children;
  });
const topTexts = async (page: Page): Promise<string[]> =>
  (await order(page)).filter((t) => t !== "");

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto("/");
  await expect(surface(page)).toBeVisible();
});

async function hoverBlock(page: Page, text: string): Promise<void> {
  const box = await blockText(page, text).boundingBox();
  if (!box) throw new Error(`no box for ${text}`);
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.move(box.x + 24, box.y + box.height / 2); // hover-in is debounced: a second move confirms
}

async function gripOf(page: Page): Promise<Locator> {
  const grip = page.getByRole("button", { name: /Drag to move|اسحب للنقل/ });
  await expect(grip).toBeVisible();
  return grip;
}

test.describe("slash menu", () => {
  test("opens at '/', filters, navigates, inserts a block and leaves the typed text on Esc", async ({
    page,
  }) => {
    await blockText(page, "The end.").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/call");
    const list = page.getByRole("listbox", { name: "Insert a block" });
    await expect(list).toBeVisible();
    await expect(list.getByRole("option").first()).toHaveText(/Callout/);
    await expect(list.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
    // The listbox is wired to the editor for assistive technology.
    await expect(surface(page)).toHaveAttribute("aria-controls", /.+/);
    await page.keyboard.press("Enter");
    await expect(list).toHaveCount(0);
    await expect(surface(page).locator("aside.satrain-callout")).toHaveCount(2);
    await expect(surface(page)).toBeFocused();
    // Esc closes and keeps what was typed.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/zzzz");
    await expect(page.locator(".satrain-menu-empty")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
    await expect(surface(page)).toContainText("/zzzz");
  });

  test("arrow keys choose, the mouse chooses, and it never opens mid-word or inside code", async ({
    page,
  }) => {
    await blockText(page, "The end.").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/");
    const list = page.getByRole("listbox");
    await expect(list.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowDown");
    await expect(list.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true");
    await list.getByRole("option", { name: /Heading 2/ }).click();
    await expect(surface(page).locator("h2").last()).toBeVisible();
    await page.keyboard.type("word/x");
    await expect(page.getByRole("listbox")).toHaveCount(0);
  });

  test("EC-OVL-04 it groups the blocks while nothing is typed, stays near the caret, and leaves words that are no command alone", async ({
    page,
  }) => {
    await blockText(page, "The end.").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/");
    const list = page.getByRole("listbox", { name: "Insert a block" });
    await expect(list.getByRole("group").first()).toHaveAccessibleName("Basics");
    await expect(list.getByRole("group", { name: "Lists" }).getByRole("option")).toHaveCount(4);
    expect((await page.locator(".satrain-slash").boundingBox())?.height).toBeLessThanOrEqual(390);
    await page.keyboard.type("he");
    await expect(list.getByRole("group")).toHaveCount(0);
    await expect(list.getByRole("option").first()).toHaveText(/Heading/);
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("or not");
    await expect(page.locator(".satrain-slash")).toHaveCount(0);
    await page.keyboard.press("Enter"); // an ordinary Enter
    await expect(surface(page)).toContainText("/or not");
  });

  test("is positioned at the slash character and stays inside the viewport", async ({ page }) => {
    await caretAtEnd(blockText(page, "The end."));
    await page.keyboard.press("Enter");
    await page.keyboard.type("/");
    const list = page.locator(".satrain-slash");
    await expect(list).toBeVisible();
    await settled(page); // entry animation and the asynchronous positioning have finished
    const m = await page.evaluate(() => {
      // The line the slash was typed on: WebKit has no box for a bare caret.
      const typed = document.createRange();
      const at = window.getSelection()?.anchorNode;
      if (at) typed.selectNodeContents(at);
      const sel = typed.getBoundingClientRect();
      const menu = document.body.querySelector(".satrain-slash")?.getBoundingClientRect();
      return {
        caretBottom: sel.bottom,
        caretLeft: sel.left,
        top: menu?.top ?? 0,
        left: menu?.left ?? 0,
        right: menu?.right ?? 0,
        bottom: menu?.bottom ?? 0,
        vw: innerWidth,
        vh: innerHeight,
      };
    });
    expect(m.left).toBeGreaterThanOrEqual(0);
    expect(m.right).toBeLessThanOrEqual(m.vw);
    expect(m.bottom).toBeLessThanOrEqual(m.vh);
    // Below the caret (6px gap) or flipped above when there is no room.
    expect(Math.abs(m.top - m.caretBottom - 6) <= 8 || m.bottom < m.caretBottom).toBe(true);
  });
});

test.describe("block handle and menu", () => {
  test("appears beside the hovered block, aligned with its first line, and hides when the pointer leaves", async ({
    page,
  }) => {
    await hoverBlock(page, "The end.");
    const grip = await gripOf(page);
    const g = await grip.boundingBox();
    const b = await blockText(page, "The end.").boundingBox();
    if (!g || !b) throw new Error("no boxes");
    expect(g.x + g.width).toBeLessThanOrEqual(b.x); // in the margin, inline-start of the block
    expect(Math.abs(g.y + g.height / 2 - (b.y + 14))).toBeLessThanOrEqual(10); // centered on the first line
    await page.mouse.move(5, 5);
    await expect(grip).toHaveCount(0);
  });

  test("EC-HND-12 a key pressed right after the pointer moved: the handle does not come up beside what is typed", async ({
    page,
  }) => {
    const line = blockText(page, "The end.");
    const box = await line.boundingBox();
    if (!box) throw new Error("no box");
    const at = { x: Math.round(box.x + 20), y: Math.round(box.y + box.height / 2) };
    await page.mouse.click(at.x, at.y);
    await page.keyboard.press("ArrowRight"); // a handle that came up with the click goes (a held Shift or Alt keeps it)
    await expect(page.locator(".satrain-handle")).toHaveCount(0);
    const seen = await line.evaluate(async (el, { x, y }) => {
      const init = { bubbles: true, clientX: x, clientY: y, pointerType: "mouse" };
      // Both in one frame, the way a busy page gets them.
      el.dispatchEvent(new PointerEvent("pointermove", init));
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "b", bubbles: true }));
      // Safari repeats the move of a mouse that lies still when the text under it changes.
      el.dispatchEvent(new PointerEvent("pointermove", init));
      const frames: number[] = [];
      for (let i = 0; i < 40; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        if (el.ownerDocument.querySelector(".satrain-handle[data-ready]")) frames.push(i);
      }
      return frames;
    }, at);
    expect(seen).toEqual([]);
  });

  test("EC-HND-04 stays with the line: past its end, in its gutter, and across the gap to the next block", async ({
    page,
  }) => {
    const centerY = async (l: Locator): Promise<number> => {
      const b = await l.boundingBox();
      if (!b) throw new Error("no box");
      return b.y + b.height / 2;
    };
    // A host that sets the text flush with its column (no gutter of its own): the handle hangs outside
    // the editor body, so the pointer on its way to the handle is outside the body too.
    await page.addStyleTag({
      content:
        ".pg-doc{margin-inline:80px} .satrain-root{--satrain-gutter:0px;--satrain-block-gap:1.1em;--satrain-content-width:100%} .satrain-root .satrain-editor-body{padding-inline:0}",
    });
    const head = blockText(page, "Last section");
    const end = blockText(page, "The end.");
    await head.scrollIntoViewIfNeeded();
    await hoverBlock(page, "Last section");
    const grip = await gripOf(page);
    const h = await head.boundingBox();
    const e = await end.boundingBox();
    if (!h || !e) throw new Error("no boxes");
    // Past the end of the line, and in the gutter between the handle and the text: still that line's handle.
    for (const x of [h.x + h.width + 30, h.x - 12]) {
      await page.mouse.move(x, h.y + h.height / 2, { steps: 4 });
      await page.waitForTimeout(200);
      await expect(grip).toBeVisible();
      expect(Math.abs((await centerY(grip)) - (h.y + h.height / 2))).toBeLessThanOrEqual(16);
    }
    // Down through the air between the heading and the paragraph: the handle never blinks out on the way.
    const x = h.x + 40;
    for (let y = h.y + h.height / 2; y <= e.y + e.height / 2; y += 4) {
      await page.mouse.move(x, y);
      await page.waitForTimeout(30);
      expect(await grip.count()).toBe(1);
    }
    await page.waitForTimeout(200);
    expect(
      Math.abs((await centerY(grip)) - (e.y + Math.min(e.height, 30) / 2)),
    ).toBeLessThanOrEqual(16);
  });

  test("EC-BHV-16 never shows while typing", async ({ page }) => {
    await hoverBlock(page, "The end.");
    await gripOf(page);
    await blockText(page, "The end.").click();
    await page.keyboard.type("x");
    await expect(page.getByRole("button", { name: /Drag to move|اسحب للنقل/ })).toHaveCount(0);
  });

  test("'+' adds a block below and opens the slash menu", async ({ page }) => {
    await hoverBlock(page, "The end.");
    await page.getByRole("button", { name: /Add a block below/ }).click();
    await expect(page.getByRole("listbox")).toBeVisible();
    await page.keyboard.type("quote");
    await page.keyboard.press("Enter");
    await expect(surface(page).locator("blockquote")).toHaveCount(2);
  });

  test("clicking the grip opens the block menu: turn into, color, direction, duplicate, delete", async ({
    page,
  }) => {
    await hoverBlock(page, "The end.");
    await (await gripOf(page)).click();
    const menu = page.getByRole("menu", { name: "Block menu" });
    await expect(menu).toBeVisible();
    expect(await menu.evaluate((el) => !!el.closest("[data-satrain-portal]"))).toBe(true);
    await menu.getByRole("menuitem", { name: "Turn into" }).click();
    await page.getByRole("menuitemradio", { name: /Heading 2/ }).click();
    await expect(surface(page).locator("h2", { hasText: "The end." })).toBeVisible();
    await expect(surface(page)).toBeFocused();
    // Color and direction apply as block attributes.
    await hoverBlock(page, "The end.");
    await (await gripOf(page)).click();
    await page.getByRole("menuitem", { name: "Color" }).click();
    await page.getByRole("menuitemradio", { name: "Red", exact: true }).first().click();
    await expect(surface(page).locator('h2[data-color="red"]')).toBeVisible();
    await hoverBlock(page, "The end.");
    await (await gripOf(page)).click();
    await page.getByRole("menuitem", { name: "More", exact: true }).click();
    await page.getByRole("menuitem", { name: "Text direction" }).click();
    await page.getByRole("menuitemradio", { name: "Right to left" }).click();
    await expect(surface(page).locator('h2[dir="rtl"]')).toBeVisible();
    // Duplicate, then delete the copy.
    await hoverBlock(page, "The end.");
    await (await gripOf(page)).click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    expect((await topTexts(page)).filter((t) => t === "The end.")).toHaveLength(2);
    await hoverBlock(page, "The end.");
    await (await gripOf(page)).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    expect((await topTexts(page)).filter((t) => t === "The end.")).toHaveLength(1);
  });

  test("keyboard: Mod-/ opens the block menu, arrows + Enter choose, Esc closes and returns to the text", async ({
    page,
  }) => {
    await blockText(page, "The end.").click();
    await page.keyboard.press("ControlOrMeta+/");
    const menu = page.getByRole("menu", { name: "Block menu" });
    await expect(menu).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(surface(page)).toBeFocused();
  });

  for (const lang of ["en", "ar"] as const) {
    test(`EC-HND-05 the block menu opens by its grip with a dozen rows, and the keys go a level down and back ${lang}`, async ({
      page,
    }) => {
      await openIn(page, lang);
      const block = surface(page).locator("p").nth(1);
      const box = await block.boundingBox();
      if (!box) throw new Error("no box");
      await page.mouse.move(box.x + 20, box.y + 10);
      await page.mouse.move(box.x + 24, box.y + 10);
      await (await gripOf(page)).click();
      const menu = page.locator(".satrain-menu[data-ready]");
      await expect(menu).toBeVisible();
      await settled(page);
      const m = await menu.boundingBox();
      if (!m) throw new Error("no box");
      // Near the hand, where the text starts, and the block it is about stays in sight.
      expect(
        Math.abs(lang === "ar" ? m.x + m.width - (box.x + box.width) : m.x - box.x),
      ).toBeLessThanOrEqual(1);
      expect(m.y).toBeGreaterThanOrEqual(box.y + box.height);
      const rows = menu.locator(".satrain-menu-item");
      expect(await rows.count()).toBeLessThanOrEqual(13);
      // The row that is marked in the list that was opened last: each level stands beside the one before.
      const on = menu.locator("[data-highlighted=true]").last();
      await expect(on).toHaveAttribute("aria-haspopup", "menu");
      const [deeper, back] =
        lang === "ar" ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"];
      await page.keyboard.press("ArrowDown"); // Color
      const color = await on.textContent();
      await page.keyboard.press(deeper);
      const swatches = 12 + 13; // words, then backgrounds: those also have yellow
      await expect(menu.getByRole("menuitemradio")).toHaveCount(swatches);
      await expect(on).toHaveAttribute("aria-checked", "true");
      await page.keyboard.press(back);
      await expect(on).toHaveText(color ?? "");
      await page.keyboard.press("Enter");
      await expect(menu.getByRole("menuitemradio")).toHaveCount(swatches);
      await page.keyboard.press("Escape"); // one level at a time
      await expect(on).toHaveText(color ?? "");
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(surface(page)).toBeFocused();
    });
  }

  test("EC-OVL-10 EC-HND-05 an open menu draws no ring around its own list; Mod-/ reopens it on the block the grip left selected", async ({
    page,
  }) => {
    const menu = page.getByRole("menu", { name: "Block menu" });
    const noRing = async (how: string): Promise<void> => {
      await expect(menu, how).toBeFocused();
      await settled(page);
      expect(await menu.evaluate((el) => getComputedStyle(el).boxShadow)).toBe("none");
      await expect(menu.locator("[data-highlighted=true]")).toHaveCount(1);
    };
    await hoverBlock(page, "The end.");
    await (await gripOf(page)).click();
    await noRing("pointer");
    // Esc closes the menu and leaves the block selected: the menu's own chord opens it again for that block.
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+/");
    await noRing("keyboard");
    await menu.getByRole("menuitem", { name: "Turn into" }).click();
    await page.getByRole("menuitemradio", { name: /Heading 3/ }).click();
    await expect(surface(page).locator("h3", { hasText: "The end." })).toBeVisible();
  });
});

test.describe("drag and drop", () => {
  async function dragBlock(
    page: Page,
    from: string,
    to: { x: number; y: number },
    opts: { alt?: boolean; cancel?: boolean } = {},
  ): Promise<void> {
    await hoverBlock(page, from);
    const grip = await gripOf(page);
    const g = await grip.boundingBox();
    if (!g) throw new Error("no grip");
    const x0 = g.x + g.width / 2;
    const y0 = g.y + g.height / 2;
    if (opts.alt) await page.keyboard.down("Alt");
    await page.mouse.move(x0, y0);
    await page.mouse.down();
    await page.mouse.move(x0 + 8, y0 - 8, { steps: 3 });
    await page.mouse.move(to.x, to.y, { steps: 14 });
    if (opts.cancel) {
      await expect(page.locator(".satrain-drop-indicator")).toBeVisible();
      await page.keyboard.press("Escape");
      await page.mouse.up();
    } else {
      await expect(page.locator(".satrain-drop-indicator")).toBeVisible();
      await page.mouse.up();
    }
    if (opts.alt) await page.keyboard.up("Alt");
  }

  test("EC-DND-01 moves a block above another in ONE undo step and announces it", async ({
    page,
  }) => {
    const before = await topTexts(page);
    expect(before.at(-2)).toContain("Last section");
    const target = await blockText(page, "Last section").boundingBox();
    if (!target) throw new Error("no target");
    await dragBlock(page, "The end.", { x: target.x + 60, y: target.y + 2 });
    const after = await topTexts(page);
    expect(after.at(-2)).toBe("The end.");
    expect(after.at(-1)).toBe("Last section");
    await expect(page.getByRole("status").filter({ hasText: "Moved 1 block" })).toBeAttached();
    await expect(page.locator(".satrain-drop-indicator, .satrain-drag-ghost")).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    expect(await topTexts(page)).toEqual(before);
  });

  test("a block grabbed near the bottom of the window does not scroll the page on its way up", async ({
    page,
    browserName,
  }) => {
    const scrolled = () => page.evaluate(() => window.scrollY);
    // Ensure "The end." sits inside the bottom autoscroll zone of the 1000 px window.
    await page.evaluate(() => {
      const e = window.__satrain?.["doc"];
      if (!e) return;
      const json = e.getJSON() as { content: unknown[] };
      const fillers = Array.from({ length: 4 }, (_, i) => ({
        type: "paragraph",
        content: [{ type: "text", text: `Filler line ${i + 1}` }],
      }));
      e.setContent({ ...json, content: [...fillers, ...json.content] });
    });
    await hoverBlock(page, "The end.");
    const g = await (await gripOf(page)).boundingBox();
    if (!g) throw new Error("no grip");
    const [x, y] = [g.x + g.width / 2, g.y + g.height / 2];
    expect(y).toBeGreaterThan(1000 - 80); // inside the zone that scrolls
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 8, y - 6, { steps: 3 });
    await expect(page.locator(".satrain-drag-ghost")).toBeVisible();
    await page.waitForTimeout(300);
    expect(await scrolled()).toBe(0);
    await page.mouse.move(x + 8, y + 8); // toward the edge: now it scrolls
    await expect.poll(scrolled).toBeGreaterThan(0);
    // The hand Playwright moves in Firefox is told to be at (0, -85) as soon as it is outside the window.
    if (browserName !== "firefox") {
      await page.mouse.move(x + 8, y - 400);
      await page.waitForTimeout(100);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.mouse.move(x + 8, 1010); // in one leap past the edge of the window: it scrolls, too
      await expect.poll(scrolled).toBeGreaterThan(0);
    }
    await page.keyboard.press("Escape");
    await page.mouse.up();
  });

  test("EC-DND-04 Escape cancels: nothing changes and the indicator is removed", async ({
    page,
  }) => {
    const before = await topTexts(page);
    const target = await blockText(page, "Last section").boundingBox();
    if (!target) throw new Error("no target");
    await dragBlock(page, "The end.", { x: target.x + 60, y: target.y + 2 }, { cancel: true });
    expect(await topTexts(page)).toEqual(before);
    await expect(page.locator(".satrain-drop-indicator, .satrain-drag-ghost")).toHaveCount(0);
  });

  test("EC-DND-06 Alt copies instead of moving (new ids, original stays)", async ({ page }) => {
    const target = await blockText(page, "Last section").boundingBox();
    if (!target) throw new Error("no target");
    await dragBlock(page, "The end.", { x: target.x + 60, y: target.y + 2 }, { alt: true });
    expect(await topTexts(page).then((t) => t.filter((x) => x === "The end.").length)).toBe(2);
    const ids = await page.evaluate(() => {
      const out: string[] = [];
      window.__satrain?.["doc"]?.tiptap.state.doc.descendants((n) => {
        if (typeof n.attrs["id"] === "string") out.push(n.attrs["id"] as string);
      });
      return out;
    });
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("EC-DND-03 a block cannot be dropped inside itself; dropping in place changes nothing", async ({
    page,
  }) => {
    const before = await topTexts(page);
    const own = await surface(page).locator(".satrain-toggle").boundingBox();
    if (!own) throw new Error("no box");
    await hoverBlock(page, "A collapsible section");
    const grip = await gripOf(page);
    const g = await grip.boundingBox();
    if (!g) throw new Error("no grip");
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.x + 12, g.y + 12, { steps: 3 });
    await page.mouse.move(own.x + 80, own.y + own.height / 2 + 1, { steps: 6 });
    await expect(page.locator(".satrain-drop-indicator")).toBeHidden(); // no-op region: no indicator
    await page.mouse.up();
    expect(await topTexts(page)).toEqual(before);
  });

  test("EC-DND-05 autoscroll: dragging near the bottom edge scrolls the page", async ({ page }) => {
    await page.setViewportSize({ width: 1200, height: 420 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await hoverBlock(page, "Satrain, a calm editor");
    const grip = await gripOf(page);
    const g = await grip.boundingBox();
    if (!g) throw new Error("no grip");
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.x + 10, g.y + 10, { steps: 3 });
    await page.mouse.move(g.x + 40, 410, { steps: 6 });
    await page.waitForTimeout(600);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(40);
    await page.keyboard.press("Escape");
    await page.mouse.up();
  });

  test("EC-DND-09 RTL: the handle sits at the inline-start (right) and dragging works", async ({
    page,
  }) => {
    await openIn(page, "ar");
    await expect(page.locator(".pg-doc .satrain-root").first()).toHaveAttribute("dir", "rtl");
    const para = surface(page).locator("p").first();
    const box = await para.boundingBox();
    if (!box) throw new Error("no box");
    await page.mouse.move(box.x + box.width - 30, box.y + 10);
    await page.mouse.move(box.x + box.width - 34, box.y + 12);
    const grip = await gripOf(page);
    const g = await grip.boundingBox();
    if (!g) throw new Error("no grip");
    expect(g.x).toBeGreaterThanOrEqual(box.x + box.width - 2); // to the right of the block
    const first = await surface(page).locator("p").first().textContent();
    const heading = await surface(page).locator("h1").first().boundingBox();
    if (!heading) throw new Error("no heading");
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.x - 8, g.y - 8, { steps: 3 });
    await page.mouse.move(heading.x + heading.width - 60, heading.y + 2, { steps: 12 });
    await page.mouse.up();
    const firstAfter = await surface(page).locator("> :first-child").textContent();
    expect(firstAfter).toBe(first);
  });
});

test.describe("multi-block selection", () => {
  test("EC-BHV-14 EC-SEL-12 rubber band in the margin selects blocks; Backspace deletes them in one step; Esc ladder", async ({
    page,
  }) => {
    const first = await blockText(page, "Built for every script").boundingBox();
    const last = await blockText(page, "Last section").boundingBox();
    const prose = await surface(page).boundingBox();
    if (!first || !last || !prose) throw new Error("no boxes");
    const marginX = prose.x - 14;
    await page.mouse.move(marginX, first.y + 2);
    await page.mouse.down();
    await page.mouse.move(marginX + 6, first.y + 40, { steps: 3 });
    await page.mouse.move(prose.x + 120, last.y + last.height - 2, { steps: 12 });
    await expect(page.locator(".satrain-rubberband")).toBeVisible();
    await page.mouse.up();
    // Every block from the first to the last, also those that draw themselves (the toggle and the formula).
    await expect(page.locator(".satrain-block-selected")).toHaveCount(8);
    const before = await topTexts(page);
    await page.keyboard.press("Backspace");
    // The rules of the key come with the first focus (EC-BHV-34): pressed in the same moment it acts when they are here.
    await expect.poll(async () => (await topTexts(page)).length).toBeLessThan(before.length);
    await page.keyboard.press("ControlOrMeta+z");
    expect(await topTexts(page)).toEqual(before);
  });

  test("EC-BHV-14 another finger or pen neither moves nor ends the rubber band", async ({
    page,
  }) => {
    const first = await blockText(page, "Built for every script").boundingBox();
    const last = await blockText(page, "Last section").boundingBox();
    const prose = await surface(page).boundingBox();
    if (!first || !last || !prose) throw new Error("no boxes");
    const x = prose.x - 14;
    const band = page.locator(".satrain-rubberband");
    await page.mouse.move(x, first.y + 2);
    await page.mouse.down();
    await page.mouse.move(prose.x + 120, last.y + last.height - 2, { steps: 12 });
    await expect(page.locator(".satrain-block-selected")).toHaveCount(8);
    const other = (type: string) =>
      page.evaluate(
        ([kind, clientX, clientY]) => {
          const init = { pointerId: 77, pointerType: "touch", bubbles: true, clientX, clientY };
          document.body.dispatchEvent(new PointerEvent(kind, init));
        },
        [type, prose.x + 20, first.y + 4] as const,
      );
    await other("pointermove");
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 50))));
    await expect(page.locator(".satrain-block-selected")).toHaveCount(8);
    await other("pointercancel");
    await expect(band).toBeVisible();
    await other("pointerup");
    await expect(band).toBeVisible();
    await page.mouse.up();
    await expect(band).toHaveCount(0);
    await expect(page.locator(".satrain-block-selected")).toHaveCount(8);
  });

  test("EC-BHV-11 a click in the margin puts the caret in the nearest block", async ({ page }) => {
    const b = await blockText(page, "The end.").boundingBox();
    const prose = await surface(page).boundingBox();
    if (!b || !prose) throw new Error("no boxes");
    await page.mouse.click(prose.x - 14, b.y + 5);
    await expect(surface(page)).toBeFocused();
    expect(
      await page.evaluate(() => window.__satrain?.["doc"]?.selection.get().from ?? 0),
    ).toBeGreaterThan(0);
  });
});

test.describe("find and replace", () => {
  test("Mod-f opens the bar; counts, navigates and highlights; replace all; Esc closes and clears", async ({
    page,
  }) => {
    await blockText(page, "The end.").click();
    await page.keyboard.press("ControlOrMeta+f");
    const find = page.getByRole("search", { name: "Find" });
    await expect(find).toBeVisible();
    const input = find.getByRole("searchbox", { name: "Find" });
    await expect(input).toBeFocused();
    await input.fill("the");
    await expect(page.locator(".satrain-search-match").first()).toBeVisible();
    const total = await page.locator(".satrain-search-match").count();
    expect(total).toBeGreaterThanOrEqual(3);
    await expect(find.locator(".satrain-find-count")).toContainText(`of ${total}`);
    await expect(page.locator(".satrain-search-current")).toHaveCount(1);
    const first = await page.locator(".satrain-search-current").boundingBox();
    await input.press("Enter");
    const second = await page.locator(".satrain-search-current").boundingBox();
    expect(second && first && (second.y !== first.y || second.x !== first.x)).toBe(true);
    // Match case narrows, regex works, invalid regex is reported.
    await find.getByRole("button", { name: "Match case" }).click();
    await expect.poll(() => page.locator(".satrain-search-match").count()).toBeLessThan(total);
    await find.getByRole("button", { name: "Match case" }).click();
    await find.getByRole("button", { name: "Regular expression" }).click();
    await input.fill("(");
    await expect(find).toContainText("Invalid regular expression");
    await find.getByRole("button", { name: "Regular expression" }).click();
    await input.fill("the");
    await find.getByRole("button", { name: "Replace", exact: true }).click();
    await find.getByRole("textbox", { name: "Replace with" }).fill("THE");
    await find.getByRole("button", { name: "Replace all" }).click();
    await expect(
      surface(page)
        .getByText(/\bTHE\b/)
        .first(),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(find).toHaveCount(0);
    await expect(page.locator(".satrain-search-match")).toHaveCount(0);
    await expect(surface(page)).toBeFocused();
    // One undo step reverts the replace-all.
    await page.keyboard.press("ControlOrMeta+z");
    await expect(surface(page).getByText(/\bTHE\b/)).toHaveCount(0);
  });

  test("prefills a selection and finds Arabic text regardless of diacritics", async ({ page }) => {
    await surface(page)
      .getByText("Lossless JSON, HTML and Markdown")
      .dblclick({ position: { x: 8, y: 8 } });
    await expect
      .poll(() => page.evaluate(() => window.__satrain?.["doc"]?.selection.get().text ?? ""))
      .toBe("Lossless");
    await page.keyboard.press("ControlOrMeta+f");
    const input = page.getByRole("searchbox", { name: "Find" });
    await expect(input).toHaveValue("Lossless");
    await input.fill("مرحبا");
    await expect(page.locator(".satrain-search-match").first()).toBeVisible();
  });
});

test.describe("toggle and table of contents", () => {
  test("the chevron opens and closes the toggle; the body is hidden when closed", async ({
    page,
  }) => {
    const toggle = surface(page).locator(".satrain-toggle");
    const chevron = toggle.getByRole("button", { name: /Expand|Collapse/ });
    await expect(toggle.getByText("Hidden until you open it.")).toBeHidden();
    await chevron.click();
    await expect(toggle.getByText("Hidden until you open it.")).toBeVisible();
    await expect(chevron).toHaveAttribute("aria-expanded", "true");
    await chevron.click();
    await expect(toggle.getByText("Hidden until you open it.")).toBeHidden();
  });

  test("clicking a table-of-contents entry moves the caret to that heading", async ({ page }) => {
    await surface(page).locator("nav.satrain-toc").getByText("Last section").click();
    await expect(surface(page)).toBeFocused();
    expect(
      await page.evaluate(
        () => window.__satrain?.["doc"]?.tiptap.state.selection.$from.parent.textContent,
      ),
    ).toBe("Last section");
  });

  test("the table of contents follows edits", async ({ page }) => {
    await blockText(page, "Last section").click();
    await page.keyboard.press("End");
    await page.keyboard.type(" (edited)");
    await expect(surface(page).locator("nav.satrain-toc")).toContainText("Last section (edited)");
  });
});
