import AxeBuilder from "@axe-core/playwright";
import { devices, expect, type Page, test } from "@playwright/test";
import { caretAtEnd, settled } from "./helpers.ts";

const { defaultBrowserType: _ignored, ...pixel } = devices["Pixel 7"];
test.beforeEach(({ browserName }) => {
  test.skip(browserName !== "chromium", "Pixel emulation is Chromium-only");
});
test.use({ ...pixel });

const toolbar = (page: Page) => page.locator(".satrain-mobile-toolbar");
const surface = (page: Page) => page.locator(".satrain-prose[contenteditable=true]").first();

async function open(page: Page, query = ""): Promise<void> {
  await page.goto(`/mobile.html${query}`);
  await expect(surface(page)).toBeVisible();
}

/** The soft keyboard cannot be summoned in an emulator: shrink the visual viewport the way iOS does. */
async function keyboard(page: Page, inset: number): Promise<void> {
  await page.evaluate((px) => {
    const vv = window.visualViewport;
    if (!vv) throw new Error("no visualViewport");
    Object.defineProperty(vv, "height", { configurable: true, value: window.innerHeight - px });
    vv.dispatchEvent(new Event("resize"));
  }, inset);
}

test("EC-MOB-04 touch: the MobileToolbar replaces the fixed toolbar and keeps the focus in the text", async ({
  page,
}) => {
  await open(page);
  await expect(page.locator(".satrain-toolbar")).toHaveCount(0);
  await surface(page).locator("p").first().click();
  await expect(toolbar(page)).toBeVisible();
  await expect(toolbar(page)).toHaveAttribute("data-context", "text");
  await page.evaluate(() => {
    const e = window.__satrain?.["doc"];
    if (!e) throw new Error("no editor");
    e.selection.set(3, 9);
  });
  await expect(toolbar(page)).toHaveAttribute("data-context", "selection");
  const bold = toolbar(page).getByRole("button", { name: "Bold" });
  await bold.tap();
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  // The editor kept focus (the keyboard would stay up).
  await expect(surface(page)).toBeFocused();
});

test("EC-MOB-01 the toolbar docks above the keyboard and follows visualViewport; caret stays visible", async ({
  page,
}) => {
  await open(page);
  await surface(page).locator("p").first().click();
  await expect(toolbar(page)).toBeVisible();
  const bottomOf = (): Promise<number> =>
    toolbar(page).evaluate((el) => el.getBoundingClientRect().bottom);
  const innerHeight = await page.evaluate(() => window.innerHeight);
  await settled(page);
  // It floats: the same air under it as beside it.
  expect(Math.abs((await bottomOf()) - (innerHeight - 8))).toBeLessThan(1.5);
  await keyboard(page, 300);
  await expect.poll(bottomOf).toBeCloseTo(innerHeight - 308, 0);
  // Typing at the end of a long document keeps the caret above the toolbar (scroll margin).
  await page.evaluate(() => window.__satrain?.["doc"]?.focus("end"));
  await page.keyboard.type(" tail");
  const caretBottom = await page.evaluate(() => {
    const r = window.getSelection()?.getRangeAt(0).getClientRects();
    const last = r?.[r.length - 1];
    return last ? last.bottom : -1;
  });
  const toolbarTop = await toolbar(page).evaluate((el) => el.getBoundingClientRect().top);
  expect(caretBottom).toBeGreaterThan(0);
  expect(caretBottom).toBeLessThanOrEqual(toolbarTop + 1);
  await keyboard(page, 0);
  await expect.poll(bottomOf).toBeCloseTo(innerHeight - 8, 0);
});

test("EC-BHV-21 EC-SEL-20 with the keyboard up the caret moving down stays above the toolbar, and the page moves by a line at a time", async ({
  page,
}) => {
  await open(page);
  await surface(page).locator("p").first().click();
  await expect(toolbar(page)).toBeVisible();
  await settled(page);
  await keyboard(page, 300);
  await page.evaluate(() => window.__satrain?.["doc"]?.focus("start"));
  const read = (): Promise<{ y: number; bottom: number; top: number }> =>
    page.evaluate(() => {
      const view = window.__satrain?.["doc"]?.tiptap.view;
      if (!view) throw new Error("no view");
      const c = view.coordsAtPos(view.state.selection.head);
      return { y: window.scrollY, bottom: c.bottom, top: c.top };
    });
  const toolbarTop = await toolbar(page).evaluate((el) => el.getBoundingClientRect().top);
  let last = (await read()).y;
  let moved = 0;
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("ArrowDown");
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    await page.waitForTimeout(60);
    const s = await read();
    expect(s.bottom, `down ${i}`).toBeLessThanOrEqual(toolbarTop + 1);
    expect(s.y - last, `down ${i}`).toBeLessThanOrEqual(120);
    moved += s.y - last;
    last = s.y;
  }
  expect(moved).toBeGreaterThan(0);
  await keyboard(page, 0);
});

test("EC-MOB-10 every MobileToolbar control is at least 44 × 44 CSS px", async ({ page }) => {
  await open(page);
  await surface(page).locator("p").first().click();
  await expect(toolbar(page)).toBeVisible();
  await settled(page);
  const sizes = await toolbar(page)
    .locator("button")
    .evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height, name: el.getAttribute("aria-label") };
      }),
    );
  expect(sizes.length).toBeGreaterThan(5);
  for (const s of sizes) {
    expect(s.w, s.name ?? "").toBeGreaterThanOrEqual(43.5);
    expect(s.h, s.name ?? "").toBeGreaterThanOrEqual(43.5);
  }
});

test("EC-MOB-01 table context shows row/column tools and undo/redo; the hide-keyboard control blurs the editor", async ({
  page,
}) => {
  await open(page);
  await page.locator("td", { hasText: "Ferry" }).first().click();
  await expect(toolbar(page)).toHaveAttribute("data-context", "table");
  await toolbar(page).getByRole("button", { name: "Insert row below" }).tap();
  await expect(page.locator("tr")).toHaveCount(3);
  await toolbar(page).getByRole("button", { name: "Undo" }).tap();
  await expect(page.locator("tr")).toHaveCount(2);
  await toolbar(page).getByRole("button", { name: "Redo" }).tap();
  await expect(page.locator("tr")).toHaveCount(3);
  await toolbar(page).getByRole("button", { name: "Hide keyboard" }).tap();
  await expect(toolbar(page)).toHaveCount(0);
});

test("EC-MOB-09 safe-area tokens exist and RTL mirrors the toolbar fades; axe is clean (light, dark, RTL)", async ({
  page,
}) => {
  for (const query of ["", "?theme=dark", "?rtl"]) {
    await open(page, query);
    await surface(page).locator("p").first().click();
    await expect(toolbar(page)).toBeVisible();
    await settled(page);
    const dirOk = await toolbar(page).evaluate((el) => el.getAttribute("dir"));
    expect(dirOk).toBe(query === "?rtl" ? "rtl" : "ltr");
    const results = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  }
  const safe = await page
    .locator(".satrain-root")
    .first()
    .evaluate((el) => getComputedStyle(el).getPropertyValue("--satrain-safe-bottom"));
  expect(safe.trim()).not.toBe("");
});

/** Boxes (viewport px) of every visible line of text in the document. */
const lines = (page: Page): Promise<{ l: number; r: number; t: number; b: number }[]> =>
  surface(page).evaluate((el) => {
    const range = document.createRange();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const out: { l: number; r: number; t: number; b: number }[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      range.selectNodeContents(node);
      for (const r of range.getClientRects())
        out.push({ l: r.left, r: r.right, t: r.top, b: r.bottom });
    }
    return out;
  });

for (const query of ["", "?rtl"]) {
  test(`EC-HND-03 touch: no part of the block handle lies on the text, whichever block is tapped ${query || "ltr"}`, async ({
    page,
  }) => {
    await open(page, query);
    for (const block of ["h1", "p", "li p", "td p"]) {
      await surface(page).locator(block).first().tap();
      await expect(toolbar(page)).toBeVisible();
      // The handle arrives 80 ms after the tap, with an entry animation: give it time to appear before looking.
      await page.waitForTimeout(400);
      const handles = await page.locator(".satrain-handle[data-ready]").evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { l: r.left, r: r.right, t: r.top, b: r.bottom };
        }),
      );
      const text = await lines(page);
      for (const h of handles)
        expect(
          text.filter((x) => h.l < x.r && h.r > x.l && h.t < x.b && h.b > x.t),
          block,
        ).toEqual([]);
      await expect(toolbar(page).getByRole("button", { name: /Drag|اسحب/ })).toBeVisible();
    }
  });
}

test("EC-HND-03 touch: the docked handle opens the menu of the caret's block, the whole table from a cell", async ({
  page,
}) => {
  await open(page);
  const grip = toolbar(page).locator(".satrain-grip");
  await surface(page).locator("li p").first().tap();
  await grip.tap();
  await expect(page.getByRole("menu", { name: "Block menu" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(surface(page)).toBeFocused();
  await surface(page).locator("td p").first().tap();
  await grip.tap();
  await page.getByRole("menuitem", { name: "Delete" }).tap();
  await expect(surface(page).locator("table")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(surface(page).locator("table")).toHaveCount(1);
});

test("EC-HND-03 EC-DND touch: dragging the docked handle moves the block in one undo step and the page stays put", async ({
  page,
}) => {
  await open(page);
  await surface(page).getByText("Everything we did not want to forget.").tap();
  await expect(toolbar(page)).toBeVisible();
  await settled(page);
  const center = async (sel: ReturnType<Page["locator"]>): Promise<{ x: number; y: number }> => {
    const b = await sel.boundingBox();
    if (!b) throw new Error("not on screen");
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const from = await center(toolbar(page).locator(".satrain-grip"));
  const to = await surface(page).getByText("Day 3:").boundingBox();
  if (!to) throw new Error("not on screen");
  const scrolled = await page.evaluate(() => window.scrollY);
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0): Promise<unknown> =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });
  await touch("touchStart", from.x, from.y);
  for (let i = 1; i <= 8; i++)
    await touch("touchMove", from.x + i * 8, from.y + ((to.y + 4 - from.y) * i) / 8);
  await expect(page.locator(".satrain-drop-indicator")).toBeVisible();
  expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  await touch("touchEnd");
  const order = (): Promise<string[]> =>
    surface(page).evaluate((el) =>
      [...el.children].map((c) => (c.textContent ?? "").slice(0, 12)).filter((t) => t !== ""),
    );
  await expect.poll(async () => (await order()).indexOf("Everything w")).toBe(5);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await order()).indexOf("Everything w")).toBe(1);
});

/** Select the first `n` letters of a paragraph the way a long press does, and wait for the bar under it. */
async function selectIn(page: Page, block: string, n = 12): Promise<void> {
  await surface(page).locator(block).first().scrollIntoViewIfNeeded();
  await surface(page)
    .locator(block)
    .first()
    .evaluate((el, count) => {
      el.closest<HTMLElement>("[contenteditable=true]")?.focus();
      const text = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
      if (!text) throw new Error("no text");
      window.getSelection()?.setBaseAndExtent(text, 0, text, count);
    }, n);
  await expect(page.locator(".satrain-bubble[data-ready]")).toBeVisible();
  await settled(page);
}
const boxes = (page: Page) =>
  page.evaluate(() => {
    const of = (r: DOMRect | undefined) => {
      if (!r) throw new Error("missing");
      return { l: r.left, r: r.right, t: r.top, b: r.bottom };
    };
    const pick = (css: string): DOMRect | undefined =>
      // What is fading out is only a picture of a bar that has gone.
      [...document.querySelectorAll(`${css}:not([data-leaving])`)][0]?.getBoundingClientRect();
    return {
      bar: of(pick(".satrain-bubble:not([data-leaving])")),
      sel: of(window.getSelection()?.getRangeAt(0).getBoundingClientRect()),
      names: [...document.querySelectorAll(".satrain-bubble:not([data-leaving]) button")].map(
        (b) => ({
          name: b.getAttribute("aria-label"),
          left: b.getBoundingClientRect().left,
          w: b.getBoundingClientRect().width,
          h: b.getBoundingClientRect().height,
        }),
      ),
    };
  });

for (const width of [320, 390]) {
  for (const query of ["", "?rtl"]) {
    test(`EC-MOB-04 touch, without the docked toolbar: the selection bar hangs under the selection, inside the window, clear of its handles ${width}${query}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 720 });
      await open(page, query ? `${query}&dock=off` : "?dock=off");
      await selectIn(page, "p");
      const { bar, sel, names } = await boxes(page);
      expect(bar.l).toBeGreaterThanOrEqual(7.5);
      expect(bar.r).toBeLessThanOrEqual(width - 7.5);
      // Near (one thumb), under the round handles the platform hangs from the ends.
      expect(bar.t - sel.b).toBeGreaterThanOrEqual(24);
      expect(bar.t - sel.b).toBeLessThanOrEqual(48);
      expect(names.map((n) => n.name).length).toBeGreaterThanOrEqual(4);
      for (const n of names) {
        expect(n.w, n.name ?? "").toBeGreaterThanOrEqual(43.5);
        expect(n.h, n.name ?? "").toBeGreaterThanOrEqual(43.5);
      }
      const [first, second] = names;
      if (!first || !second) throw new Error("no controls");
      if (query) expect(first.left).toBeGreaterThan(second.left);
      else expect(first.left).toBeLessThan(second.left);
      await page.locator(".satrain-bubble button").first().tap();
      await expect(surface(page).locator("p strong").first()).toBeVisible();
      await expect(surface(page)).toBeFocused();
    });
  }
}

test("EC-MOB-04 touch, without the docked toolbar: near the keyboard the bar goes over the selection, clear of the system's menu, and leaves with it", async ({
  page,
}) => {
  await open(page, "?dock=off");
  await selectIn(page, "p");
  const third = surface(page).getByText("Day 3:");
  const box = await third.boundingBox();
  if (!box) throw new Error("no box");
  // The keyboard's top edge lands right under paragraph 3.
  const inner = await page.evaluate(() => window.innerHeight);
  await keyboard(page, Math.round(inner - box.y - box.height - 10));
  await page.evaluate(() => {
    const p = [...document.querySelectorAll(".satrain-prose p")].find((el) =>
      el.textContent?.startsWith("Day 3:"),
    );
    const text = p?.firstChild;
    if (text) window.getSelection()?.setBaseAndExtent(text, 0, text, 11);
  });
  await expect(async () => {
    const { bar, sel } = await boxes(page);
    expect(bar.b).toBeLessThan(sel.t);
  }).toPass({ timeout: 5000 });
  await settled(page);
  const { bar, sel } = await boxes(page);
  expect(sel.t - bar.b).toBeGreaterThanOrEqual(56);
  expect(bar.t).toBeGreaterThanOrEqual(0);
  // Scrolled away, the selection takes its bar with it: it never waits at the edge of the window.
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect(page.locator(".satrain-bubble[data-ready]")).toHaveCount(0);
});

test("EC-MOB-01 touch: table commands have one place, the docked toolbar, for a caret and for several cells", async ({
  page,
}) => {
  await open(page);
  await surface(page).locator("td p").first().tap();
  await expect(toolbar(page)).toHaveAttribute("data-context", "table");
  await page.waitForTimeout(400);
  await expect(page.locator(".satrain-table-tools")).toHaveCount(0);
  await expect(page.locator(".satrain-bubble")).toHaveCount(0);
  await caretAtEnd(surface(page).locator("td p").first()); // End scrolls on macOS, it does not move the caret
  await page.keyboard.press("Shift+ArrowRight");
  await expect(surface(page).locator(".selectedCell")).toHaveCount(2);
  await expect(toolbar(page)).toHaveAttribute("data-context", "table");
  await page.waitForTimeout(400);
  await expect(page.locator(".satrain-bubble")).toHaveCount(0);
  await toolbar(page).getByRole("button", { name: "Merge cells" }).tap();
  await expect(surface(page).locator("tr").first().locator("td")).toHaveCount(1);
  // The cell color moved here with the rest; its menu keeps the toolbar it hangs from.
  await toolbar(page).getByRole("button", { name: "Cell color" }).tap();
  await expect(toolbar(page)).toBeVisible();
  await page.getByRole("menuitemradio", { name: "Blue", exact: true }).tap();
  await expect(surface(page).locator('td[data-bg="blue-bg"]')).toHaveCount(1);
});

for (const query of ["", "?rtl"]) {
  test(`EC-MOB-10 touch: the docked toolbar never cuts a button in half, at rest or scrolled ${query}`, async ({
    page,
  }) => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 720 });
      await open(page, query);
      // From one set of buttons to another: the row starts at its first one again.
      await surface(page).locator("td p").first().tap();
      await expect(toolbar(page)).toHaveAttribute("data-context", "table");
      await surface(page).locator("p").first().tap();
      await expect(toolbar(page)).toHaveAttribute("data-context", "text");
      await settled(page);
      expect(
        await toolbar(page)
          .locator(".satrain-mobile-scroll")
          .evaluate((el) => el.scrollLeft),
      ).toBe(0);
      const cut = (): Promise<string[]> =>
        toolbar(page)
          .locator(".satrain-mobile-scroll")
          .evaluate((el) => {
            const box = el.getBoundingClientRect();
            return [...el.querySelectorAll("button")]
              .filter((b) => {
                const r = b.getBoundingClientRect();
                const seen = Math.min(r.right, box.right) - Math.max(r.left, box.left);
                return seen > 1 && seen < r.width - 1;
              })
              .map((b) => b.getAttribute("aria-label") ?? "");
          });
      expect(await cut(), `${width} at rest`).toEqual([]);
      for (const by of [60, 170, 2000]) {
        await toolbar(page)
          .locator(".satrain-mobile-scroll")
          .evaluate(
            (el, d) => el.scrollBy({ left: getComputedStyle(el).direction === "rtl" ? -d : d }),
            by,
          );
        await page.waitForTimeout(250);
        expect(await cut(), `${width} scrolled ${by}`).toEqual([]);
      }
    }
  });
}

test("EC-MED-12 touch: the tools of a picture fit a 320 px window with 44 px targets", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.route("https://pictures.example/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="teal"/></svg>',
    }),
  );
  await open(page);
  await page.evaluate(() => {
    const e = window.__satrain?.["doc"];
    const first = e?.blocks.list()[1];
    if (first)
      e?.blocks.insert(
        { type: "image", attrs: { src: "https://pictures.example/a.svg" } },
        { after: first.id },
      );
  });
  const picture = surface(page).locator("img").first();
  await picture.scrollIntoViewIfNeeded();
  await picture.tap();
  // They are in the docked bar: a second bar over the picture hid what it is about (EC-MOB-18).
  const tools = page.locator(".satrain-mobile-toolbar:not([data-leaving])");
  await expect(tools).toHaveAttribute("data-context", "whole");
  await expect(page.locator(".satrain-media-tools")).toHaveCount(0);
  await settled(page);
  const r = await tools.boundingBox();
  if (!r) throw new Error("no box");
  expect(r.x).toBeGreaterThanOrEqual(7.5);
  expect(r.x + r.width).toBeLessThanOrEqual(312.5);
  for (const b of await tools.locator("button, a").all()) {
    const s = await b.boundingBox();
    expect(s?.width).toBeGreaterThanOrEqual(43.5);
    expect(s?.height).toBeGreaterThanOrEqual(43.5);
  }
  await tools.getByRole("button", { name: "Alignment" }).tap();
  await page.getByRole("menuitemradio", { name: "Center" }).tap();
  await expect(page.locator('.satrain-prose [data-align="center"]').first()).toBeVisible();
});

for (const width of [320, 390]) {
  test(`EC-MOB-10 touch: the find bar is even rows of whole controls at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page);
    await surface(page).locator("p").first().tap();
    await page.keyboard.press("ControlOrMeta+f");
    const bar = page.locator(".satrain-find");
    await expect(bar).toBeVisible();
    await expect(bar.locator("input")).toHaveCount(1);
    await bar.locator(".satrain-find-more").tap(); // what to put instead comes on demand
    await settled(page);
    const measure = () =>
      bar.locator("input, button").evaluateAll((els) =>
        els.map((el) => {
          const r = el.getBoundingClientRect();
          return { t: Math.round(r.top), l: r.left, r: r.right, h: r.height, w: r.width };
        }),
      );
    // The button that was tapped comes back to its full size first.
    await expect.poll(async () => new Set((await measure()).map((x) => x.t)).size).toBe(4);
    const parts = await measure();
    for (const x of parts) {
      expect(x.h).toBeGreaterThanOrEqual(43.5);
      expect(x.w).toBeGreaterThanOrEqual(43.5);
      expect(x.l).toBeGreaterThanOrEqual(0);
      expect(x.r).toBeLessThanOrEqual(width);
    }
  });
}

test("EC-MOB-20 a form that arrives after its sheet still stands on the keyboard: a comment on a word", async ({
  page,
}) => {
  await page.goto("/collab.html");
  const word = page.locator(".satrain-prose p").first();
  await expect(word).toBeVisible();
  await page.waitForLoadState("networkidle");
  await word.dblclick({ position: { x: 45, y: 10 } });
  await keyboard(page, 300);
  await page.getByRole("button", { name: "Comment", exact: true }).first().tap();
  const field = page.locator(".satrain-dock [contenteditable=true]");
  await expect(field).toBeFocused();
  await settled(page);
  const sheet = await page.locator(".satrain-dock").boundingBox();
  const height = await page.evaluate(() => document.documentElement.clientHeight);
  expect((sheet?.y ?? 0) + (sheet?.height ?? 0)).toBeLessThanOrEqual(height - 300);
  await page.keyboard.type("Is this right?");
  await page.locator(".satrain-dock").getByRole("button", { name: "Comment" }).tap();
  await expect(page.locator(".satrain-dock")).toHaveCount(0);
  await expect(page.locator(".satrain-comments").first()).toContainText("Is this right?");
});

test("EC-MOB-22 a phone on its side with the keyboard open: what little is left of the page is for the line, not for the bar", async ({
  page,
}) => {
  await open(page);
  await surface(page).locator("p").first().click();
  await expect(toolbar(page)).toBeVisible();
  const height = await page.evaluate(() => window.innerHeight);
  await keyboard(page, height - 90);
  await expect(page.locator(".satrain-mobile-toolbar:not([data-leaving])")).toHaveCount(0);
  await expect(surface(page)).toBeFocused();
  await keyboard(page, 300);
  await expect(toolbar(page)).toBeVisible();
});

test("EC-MOB-23 a list that grows upward under a finger leaves the line being typed clear above it", async ({
  page,
}) => {
  await page.goto("/look.html");
  const line = surface(page).locator(":scope > p").last();
  await line.scrollIntoViewIfNeeded();
  await line.tap();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/tab");
  const list = page.locator(".satrain-dock-list:not([data-leaving])");
  await expect(list).toBeVisible();
  const tall = async (): Promise<number> => (await list.boundingBox())?.height ?? 0;
  await expect.poll(tall).toBeLessThan(200);
  // The person scrolls back until the line stands right above the short list.
  const gap = async (): Promise<number> => {
    const [a, b] = [await line.boundingBox(), await list.boundingBox()];
    return a && b ? b.y - a.y - a.height : 0;
  };
  await page.evaluate((by) => window.scrollBy(0, -by), (await gap()) - 4);
  expect(await gap()).toBeLessThan(20);
  for (let i = 0; i < 3; i++) await page.keyboard.press("Backspace");
  await expect.poll(tall).toBeGreaterThan(200);
  await expect.poll(gap).toBeGreaterThanOrEqual(0);
});

test("EC-MOB-38 what stands below an editor does not move when the toolbar comes and goes", async ({
  page,
}) => {
  await open(page);
  const root = page.locator(".satrain-root").first();
  await root.evaluate((el) => {
    const below = el.ownerDocument.createElement("div");
    below.id = "below";
    below.style.blockSize = "900px";
    el.after(below);
  });
  const below = page.locator("#below");
  const top = () =>
    below.evaluate((el) => Math.round(el.getBoundingClientRect().top + window.scrollY));
  const before = await top();
  await surface(page).locator("p").first().click();
  await expect(toolbar(page)).toBeVisible();
  await settled(page);
  expect(await top()).toBe(before);
  // Without anything below it the last line can still rise above the toolbar.
  await below.evaluate((el) => el.remove());
  await surface(page).blur();
  await expect(toolbar(page)).toBeHidden();
  await surface(page).locator("p").first().click();
  await expect(toolbar(page)).toBeVisible();
  await settled(page);
  const end = await surface(page).evaluate((el) => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    return el.lastElementChild?.getBoundingClientRect().bottom ?? Number.POSITIVE_INFINITY;
  });
  const bar = await toolbar(page).evaluate((el) => el.getBoundingClientRect().top);
  expect(end).toBeLessThanOrEqual(bar);
});
