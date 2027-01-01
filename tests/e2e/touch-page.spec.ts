import { devices, expect, type Page, test } from "@playwright/test";
import { settled } from "./helpers.ts";

/** `<Editor />` with no option on a phone: what a finger does to the page. Runs in Chromium and in WebKit. */
const { defaultBrowserType: _browser, ...phone } = devices["iPhone 14"];
test.use({ ...phone });

const text = (page: Page) => page.locator(".satrain-prose[contenteditable=true]").first();
const bar = (page: Page) => page.locator(".satrain-mobile-toolbar:not([data-leaving])");
async function open(page: Page, query = "?full"): Promise<void> {
  await page.goto(`/bare.html${query}`);
  await expect(text(page)).toBeVisible();
  await page.waitForLoadState("networkidle");
}

test("a finger ticks a task: no keyboard, no caret, no jump, and one undo takes it back", async ({
  page,
}) => {
  await open(page);
  const box = page.getByRole("checkbox", { name: "Rent a car" });
  await box.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await box.tap();
  await expect(box).toBeChecked();
  await expect(text(page)).not.toBeFocused();
  await expect(bar(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.scrollY)).toBe(before);
  await page.evaluate(() => window.__satrain?.["bare"]?.commands.undo());
  await expect(box).not.toBeChecked();
});

test("while writing, ticking a task keeps the caret and the keyboard where they are", async ({
  page,
}) => {
  await open(page);
  await text(page).getByText("Rent a car", { exact: true }).tap();
  await expect(text(page)).toBeFocused();
  const caret = () => page.evaluate(() => window.__satrain?.["bare"]?.selection.range().from);
  // The browser reports a caret set by a tap a moment later.
  await expect.poll(caret).toBeGreaterThan(1);
  const at = await caret();
  await page.getByRole("checkbox", { name: "Rent a car" }).tap();
  await expect(page.getByRole("checkbox", { name: "Rent a car" })).toBeChecked();
  await expect(text(page)).toBeFocused();
  expect(await caret()).toBe(at);
});

test("EC-BID-04 an Arabic item in an English page starts at the right in every engine", async ({
  page,
}) => {
  await open(page);
  const gap = await text(page)
    .locator("li[data-checked]")
    .filter({ hasText: "شراء" })
    .evaluate((li) => {
      const range = document.createRange();
      range.selectNodeContents(li.querySelector("p") ?? li);
      const box = li.querySelector("input")?.getBoundingClientRect();
      return (box?.left ?? 0) - range.getBoundingClientRect().right;
    });
  expect(gap).toBeGreaterThan(0);
  expect(gap).toBeLessThan(20);
});

const sheet = (page: Page) => page.locator(".satrain-dock-layer:not([data-leaving]) .satrain-dock");
const json = (page: Page): Promise<string> =>
  page.evaluate(() => JSON.stringify(window.__satrain?.["bare"]?.getJSON()));

test("a sheet closes by a press beside it, Esc and a pull, and the text has the focus again", async ({
  page,
}) => {
  await open(page);
  await text(page).locator("p").first().tap();
  const add = bar(page).getByRole("button", { name: "Insert" });
  const closed = async (): Promise<void> => {
    await expect(page.locator(".satrain-dock-layer")).toHaveCount(0);
    await expect(text(page)).toBeFocused();
    await expect(bar(page)).toBeVisible();
  };
  await add.tap();
  await expect(sheet(page)).toHaveCount(1);
  // One sheet, never a second picture of it behind.
  expect(await page.locator(".satrain-dock").count()).toBe(1);
  await page.touchscreen.tap(190, 30);
  await closed();
  await add.tap();
  await expect(sheet(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await closed();
  await add.tap();
  await expect(sheet(page)).toBeVisible();
  await sheet(page).evaluate(async (el) => {
    const { left, top } = el.getBoundingClientRect();
    // Safari has no constructor for touches: an event that carries the points is the same to the page.
    const send = (type: string, y: number): void => {
      const touch = { identifier: 1, target: el, clientX: left + 90, clientY: top + 8 + y };
      const touches = type === "touchend" ? [] : [touch];
      const event = new Event(type, { bubbles: true, cancelable: true });
      el.dispatchEvent(Object.assign(event, { touches, changedTouches: [touch] }));
    };
    send("touchstart", 0);
    for (let y = 20; y <= 260; y += 20) {
      send("touchmove", y);
      await new Promise((r) => requestAnimationFrame(r));
    }
    send("touchend", 260);
  });
  await closed();
});

test("a block added from the sheet comes after the caret's block, ready to type in, in one step", async ({
  page,
}) => {
  await open(page);
  await text(page).locator("p").first().tap();
  const before = await json(page);
  await bar(page).getByRole("button", { name: "Insert" }).tap();
  await sheet(page).getByRole("menuitem", { name: "Heading 2" }).tap();
  await expect(text(page)).toBeFocused();
  await expect(sheet(page)).toHaveCount(0);
  await page.keyboard.type("Sunday");
  await expect(text(page).locator("p + h2").first()).toHaveText("Sunday");
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  expect(await json(page)).toBe(before);
});

for (const [name, made] of [
  ["Heading 2", "h2"],
  ["Table", ".tableWrapper"],
  ["Database", ".satrain-database"],
] as const)
  test(`EC-LST-19 · ${name} from the sheet with the caret in a list ends the list there, and is on the screen`, async ({
    page,
  }) => {
    await open(page, "?full&db");
    await text(page).getByText("Old fort", { exact: true }).tap();
    await expect(bar(page)).toBeVisible();
    const before = await json(page);
    await bar(page).getByRole("button", { name: "Insert" }).tap();
    await sheet(page).getByRole("menuitem", { name, exact: true }).tap();
    const block = text(page).locator(`ul:has-text("Old fort") + ${made}`);
    await expect(block).toBeVisible();
    await expect(sheet(page)).toHaveCount(0);
    await expect(block).toBeInViewport();
    if (name === "Database") {
      await expect(page.getByRole("textbox", { name: "Database name" })).toBeFocused();
      await page.keyboard.press("Enter"); // the keyboard stays: the first cell is there to write in
      await expect(block.locator("[data-cell='0:0'] input")).toBeFocused();
      await page.keyboard.press("Escape");
    }
    await page.evaluate(() => window.__satrain?.["bare"]?.commands.undo());
    if (name === "Database") await page.evaluate(() => window.__satrain?.["bare"]?.commands.undo());
    expect(await json(page)).toBe(before);
  });

test("EC-MOB-15 · the list of `/` stands on the lower edge as wide as the toolbar, clear of the line being typed", async ({
  page,
}) => {
  await open(page);
  await text(page).getByText("Old fort", { exact: true }).tap();
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const list = page.locator(".satrain-dock-list");
  await expect(list).toBeVisible();
  const line = text(page).locator("li", { hasText: /^\/$/ });
  const at = async () => ({ list: await list.boundingBox(), line: await line.boundingBox() });
  await expect
    .poll(async () => {
      const { list: l, line: t } = await at();
      return l && t ? l.y - (t.y + t.height) : -1;
    })
    .toBeGreaterThanOrEqual(0);
  await settled(page);
  // The line says what typing does now, and stops saying it with the first letter.
  const hint = () =>
    text(page)
      .locator("li p")
      .filter({ hasText: /^\/q?$/ })
      .evaluate((el) => getComputedStyle(el, "::after").content);
  expect(await hint()).toContain("Search blocks");
  const { list: box } = await at();
  const width = page.viewportSize()?.width ?? 0;
  expect(box?.x).toBeCloseTo(8, 0);
  expect(box?.width).toBeCloseTo(width - 16, 0);
  for (const row of await list.getByRole("option").all())
    expect((await row.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(43.5);
  await page.keyboard.type("q");
  await expect.poll(hint).toBe("none");
  await page.keyboard.type("uote");
  await list.getByRole("option", { name: "Quote" }).tap();
  await expect(list).toHaveCount(0);
  await expect(text(page)).toBeFocused();
  await expect(text(page).locator("blockquote")).not.toHaveCount(0);
});

test("EC-MOB-39 · a list over a line that is clear of it moves nothing, and leaves no empty room behind", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(() => window.__satrain?.["doc"]?.isMounted);
  await page.evaluate(() =>
    window.__satrain?.["doc"]?.setContent({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Short" }] },
        { type: "paragraph" },
      ],
    } as never),
  );
  await page.locator(".pg-doc .ProseMirror > p").nth(1).tap();
  await expect(bar(page)).toBeVisible();
  await settled(page);
  const foot = async (): Promise<number> =>
    Math.round((await page.locator(".pg-doc .satrain-status").boundingBox())?.y ?? -1);
  const before = await foot();
  await page.keyboard.type("/");
  const list = page.locator(".satrain-dock-list");
  await expect(list).toBeVisible();
  await settled(page);
  expect(await foot()).toBe(before);
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  expect(await foot()).toBe(before);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test("a block menu closed without a choice gives the caret back where it was", async ({ page }) => {
  await open(page);
  await text(page).getByText("Old fort", { exact: true }).tap();
  const range = () => page.evaluate(() => window.__satrain?.["bare"]?.selection.range());
  await expect.poll(async () => (await range())?.from).toBeGreaterThan(1);
  const before = await range();
  await bar(page).locator(".satrain-grip").tap();
  await expect(sheet(page)).toBeVisible();
  await page.touchscreen.tap(190, 30);
  await expect(sheet(page)).toHaveCount(0);
  await expect.poll(range).toEqual(before);
  await expect(bar(page)).toHaveAttribute("data-context", "text");
});

test("EC-SEL-30 · a selected block has one marking: no caret color for the phone to draw handles in", async ({
  page,
}) => {
  await open(page);
  await text(page).getByText("Old fort", { exact: true }).tap();
  const caret = () => text(page).evaluate((el) => getComputedStyle(el).caretColor);
  const shown = await caret();
  expect(shown).not.toMatch(/\/ 0\)|, 0\)$/);
  await bar(page).locator(".satrain-grip").tap();
  await expect(sheet(page)).toBeVisible();
  await expect.poll(caret).toMatch(/\/ 0\)|, 0\)$/);
  await page.touchscreen.tap(190, 30);
  await expect.poll(caret).toBe(shown);
});

test("EC-MOB-13 · a tap in a cell writes in that cell, also when the phone puts the caret in the next one", async ({
  page,
}) => {
  await open(page);
  const cell = text(page).getByText("8:30 AM", { exact: true });
  await cell.tap({ position: { x: 25, y: 10 } });
  await expect(bar(page)).toHaveAttribute("data-context", "table");
  const line = () =>
    page.evaluate(() => {
      const editor = window.__satrain?.["bare"];
      return editor?.tiptap.state.selection.$from.parent.textContent;
    });
  await expect.poll(line).toBe("8:30 AM");
  // What Safari does with this text: the caret comes a moment after the click, at the start of the next cell.
  await page.waitForTimeout(500);
  await cell.evaluate((el) =>
    el.addEventListener(
      "click",
      () =>
        setTimeout(() => {
          const next = [...(el.closest("tr")?.querySelectorAll("p") ?? [])].at(-1);
          if (next?.firstChild) getSelection()?.collapse(next.firstChild, 0);
        }, 20),
      { once: true },
    ),
  );
  await cell.tap({ position: { x: 25, y: 10 } });
  await page.waitForTimeout(300);
  expect(await line()).toBe("8:30 AM");
  // Later moves are the person's own: the space bar held as a trackpad, a grabber.
  await page.waitForTimeout(300);
  await text(page)
    .getByText("3 OMR", { exact: true })
    .evaluate((el) => {
      if (el.firstChild) getSelection()?.collapse(el.firstChild, 1);
    });
  await expect.poll(line).toBe("3 OMR");
});

test("EC-MOB-14 · the handles of a table come and go with the keyboard", async ({ page }) => {
  await open(page);
  const handles = page.locator(".satrain-table-grips");
  await text(page).getByText("8:30 AM", { exact: true }).tap();
  await expect(handles).toBeVisible();
  await page.getByRole("button", { name: "Cell options" }).tap();
  await expect(sheet(page)).toBeVisible();
  await expect(handles).toBeVisible();
  await page.touchscreen.tap(190, 30);
  await expect(sheet(page)).toHaveCount(0);
  await text(page).evaluate((el) => (el as HTMLElement).blur());
  await expect(handles).toHaveCount(0);
});

test("EC-MOB-28 · a tap on the handle of a row or a column opens its sheet, and it stays", async ({
  page,
}) => {
  await open(page);
  for (const name of ["Row 2 options", "Column 2 options"]) {
    await text(page).getByText("8:30 AM", { exact: true }).tap();
    await page.getByRole("button", { name, exact: true }).tap();
    await settled(page);
    // The end of the same tap comes a moment after the sheet, where its shade is by then.
    await page.waitForTimeout(400);
    await expect(sheet(page), name).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Duplicate" })).toBeVisible();
    await page.touchscreen.tap(190, 30);
    await expect(sheet(page)).toHaveCount(0);
  }
});

test("the list of `/` goes with the keyboard, and what was typed stays", async ({ page }) => {
  await open(page);
  await text(page).getByText("Old fort", { exact: true }).tap();
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const list = page.locator(".satrain-dock-list:not([data-leaving])");
  await expect(list).toBeVisible();
  await text(page).evaluate((el) => (el as HTMLElement).blur());
  await expect(list).toHaveCount(0);
  await expect(text(page).locator("li", { hasText: /^\/$/ })).toHaveCount(1);
});

test("EC-MOB-17 · a finger can open a link: the bar offers it while the caret is in one", async ({
  page,
  context,
}) => {
  await context.route("https://example.com/**", (route) => route.fulfill({ body: "There" }));
  await open(page);
  await text(page).getByText("two days", { exact: true }).tap();
  await expect(bar(page)).toBeVisible();
  const button = bar(page).getByRole("button", { name: "Open link" });
  await expect(button).toHaveCount(0);
  await text(page).getByRole("link", { name: "a link" }).tap();
  // A phone puts the caret at the end of the word: the link is before it then.
  await page.evaluate(() => {
    const editor = window.__satrain?.["bare"];
    const link = document.evaluate("//a[.='a link']", document).iterateNext();
    const view = editor?.tiptap.view;
    const end = link && view ? view.posAtDOM(link, 0) + 6 : 1;
    editor?.selection.set(end, end);
  });
  const [opened] = await Promise.all([context.waitForEvent("page"), button.tap()]);
  await opened.waitForLoadState();
  expect(opened.url()).toBe("https://example.com/");
});

test("nothing stays gray where a finger has been", async ({ page }) => {
  await open(page);
  const arrow = text(page).locator(".satrain-toggle__chevron");
  await arrow.tap();
  await expect(text(page).getByText("A hat, sunscreen")).toBeVisible();
  await expect
    .poll(() => arrow.evaluate((el) => getComputedStyle(el).backgroundColor))
    .toMatch(/rgba\(0, 0, 0, 0\)|\/ 0\)/);
});

test("EC-MOB-04 · selected words have one toolbar, the docked one: the phone's own menu needs the place", async ({
  page,
}) => {
  await open(page);
  await text(page).getByText("two days", { exact: true }).tap();
  await expect(bar(page)).toHaveAttribute("data-context", "text");
  await page.evaluate(() => window.__satrain?.["bare"]?.selection.set(33, 41));
  await expect(bar(page)).toHaveAttribute("data-context", "selection");
  await page.waitForTimeout(700);
  await expect(page.locator(".satrain-bubble")).toHaveCount(0);
});

test("EC-MOB-18 · a tapped picture has its tools in the docked bar, no keyboard, and the page stays", async ({
  page,
}) => {
  await open(page);
  const prose = page.locator(".satrain-prose").first();
  const picture = prose.getByRole("img", { name: "Mountains" });
  await picture.scrollIntoViewIfNeeded();
  const top = await page.evaluate(() => scrollY);
  await picture.tap();
  await expect(bar(page)).toHaveAttribute("data-context", "whole");
  await expect(bar(page).getByRole("button", { name: "Bold" })).toHaveCount(0);
  await expect(page.locator(".satrain-media-tools")).toHaveCount(0);
  // For the browser there is nothing to type into: this is what keeps a phone from opening its keyboard.
  await expect(prose).toHaveAttribute("contenteditable", "false");
  await expect(prose).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBe(top);
  // The bars that resize are inside its two sides, halfway up.
  await settled(page);
  for (const side of ["start", "end"]) {
    const d = await page
      .locator(`.satrain-media-handle[data-side=${side}][data-ready]`)
      .boundingBox();
    const p = await picture.boundingBox();
    if (!d || !p) throw new Error("no boxes");
    expect(Math.abs(d.y + d.height / 2 - (p.y + p.height / 2)), side).toBeLessThan(2);
    const off = side === "start" ? d.x - p.x : p.x + p.width - d.x - d.width;
    expect(Math.abs(off), side).toBeLessThan(2);
  }
  // Words about it are asked for in a sheet.
  await bar(page).getByRole("button", { name: "Alternative text" }).tap();
  const field = page.getByRole("textbox", { name: "Alternative text" });
  await expect(field).toBeFocused();
  await field.fill("Hills at noon");
  await page.keyboard.press("Enter");
  await expect(prose.getByRole("img", { name: "Hills at noon" })).toBeVisible();
  await expect(prose).toBeFocused();
  // A press beside the sheet leaves it: what was typed stays.
  await bar(page).getByRole("button", { name: "Alternative text" }).tap();
  await expect(field).toBeFocused();
  await field.fill("Hills at dusk");
  await page.touchscreen.tap(180, 40);
  await expect(field).toHaveCount(0);
  await expect(prose.getByRole("img", { name: "Hills at dusk" })).toBeVisible();
  // The next tap in the text can be typed at.
  await prose.getByText("Mutrah Fort", { exact: true }).tap();
  await expect(prose).toHaveAttribute("contenteditable", "true");
  await expect(bar(page)).toHaveAttribute("data-context", "table");
  await page.keyboard.type("!");
  // The caret is where the finger was, inside the words.
  await expect(prose.locator("td", { hasText: "!" })).toHaveText(/^Mu.*rt!?$/);
});

for (const writing of [true, false])
  test(`EC-MOB-18 · a finger that scrolls the page from a picture changes nothing${writing ? " for who is writing" : ""}`, async ({
    page,
  }) => {
    await open(page);
    const prose = page.locator(".satrain-prose").first();
    const line = prose.locator("> p").first();
    if (writing) await line.tap();
    const press = (type: string): Promise<void> =>
      prose.getByRole("img", { name: "Mountains" }).evaluate((el, name) => {
        const init = { bubbles: true, cancelable: true, pointerType: "touch", pointerId: 7 };
        el.dispatchEvent(new PointerEvent(name, init));
      }, type);
    await press("pointerdown");
    if (writing) await expect(prose).toBeFocused();
    await press("pointercancel"); // the page has taken the finger to scroll
    await expect(prose).toHaveAttribute("contenteditable", "true");
    if (!writing) return;
    await expect(prose).toBeFocused();
    await page.keyboard.type("Zq");
    await expect(line).toContainText("Zq");
  });

test("EC-MOB-18 · a tapped line is deleted from the bar, and undo brings it back", async ({
  page,
}) => {
  await open(page);
  const line = page.locator(".satrain-prose hr");
  await line.scrollIntoViewIfNeeded();
  await line.tap();
  await expect(bar(page)).toHaveAttribute("data-context", "whole");
  await bar(page).getByRole("button", { name: "Remove" }).tap();
  await expect(line).toHaveCount(0);
  await expect(text(page)).toBeVisible();
  await page.evaluate(() => window.__satrain?.["bare"]?.commands.undo());
  await expect(line).toHaveCount(1);
});

test("EC-MOB-19 · one tap on a cell of a database is there to write", async ({ page }) => {
  await open(page, "?db");
  await page.evaluate(async () => {
    const e = window.__satrain?.["bare"];
    const made = await e?.databases.provider?.create({ view: "table" });
    e?.commands.insertBlock("database", {
      databaseId: made?.databaseId ?? null,
      viewId: made?.viewId ?? null,
    });
  });
  const cell = page.locator('.satrain-database [data-cell="1:0"]');
  await cell.tap();
  await expect(cell.getByRole("textbox")).toBeFocused();
  await page.keyboard.type("Nizwa");
  await page.keyboard.press("Enter");
  await expect(cell).toContainText("Nizwa");
  // Choices come in a sheet: the search waits, so that no keyboard covers them, and each is easy to hit.
  await page.locator('.satrain-database [data-cell="1:1"]').tap();
  const choice = page.getByRole("option", { name: "In progress" });
  await expect(choice).toBeVisible();
  await expect(page.getByRole("combobox")).not.toBeFocused();
  await settled(page);
  expect((await choice.boundingBox())?.height).toBeGreaterThanOrEqual(43.5);
  // Somebody with a keyboard just writes or goes down the list: the first key starts the search.
  const at = (): Promise<string | null> => page.locator("[role=option][data-active]").textContent();
  const first = await at();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("combobox")).toBeFocused();
  expect(await at()).not.toBe(first);
  await page.keyboard.type("in pro");
  await expect(page.getByRole("option")).toHaveCount(2); // the one found, and the offer to create it
  await choice.tap();
  await expect(page.locator('.satrain-database [data-cell="1:1"]')).toContainText("In progress");
  // Opened with a key of a keyboard that is attached, the search is there to write.
  await page.keyboard.press("Enter");
  await expect(page.getByRole("combobox")).toBeFocused();
});

test("EC-MOB-19 · a finger that scrolls a database sideways moves no cell mark", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "real touch scrolling needs the Chromium protocol");
  await open(page, "?db");
  await page.evaluate(async () => {
    const e = window.__satrain?.["bare"];
    const made = await e?.databases.provider?.create({ view: "table" });
    e?.commands.insertBlock("database", {
      databaseId: made?.databaseId ?? null,
      viewId: made?.viewId ?? null,
    });
  });
  const mark = page.locator('.satrain-database [role=gridcell][tabindex="0"]');
  await expect(mark).toHaveAttribute("data-cell", "0:0");
  const box = await page.locator('.satrain-database [data-cell="2:1"]').boundingBox();
  if (!box) throw new Error("no box");
  const cdp = await page.context().newCDPSession(page);
  const y = box.y + box.height / 2;
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y }] });
  await touch("touchStart", box.x + 60);
  for (let i = 1; i <= 8; i++) await touch("touchMove", box.x + 60 - i * 15);
  await touch("touchEnd");
  await expect
    .poll(() =>
      page
        .locator(".satrain-db-grid")
        .evaluate((el) => el.scrollLeft || el.parentElement?.scrollLeft || 0),
    )
    .toBeGreaterThan(40);
  await expect(mark).toHaveAttribute("data-cell", "0:0");
  await expect(page.locator(".satrain-dock")).toHaveCount(0);
});

test("EC-MED-37 · photos chosen on a phone are in the page, and nothing of the upload stays", async ({
  page,
}) => {
  await open(page);
  await page.locator(".satrain-prose").tap();
  const photo = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 420;
    canvas.getContext("2d")?.fillRect(0, 0, 640, 420);
    return canvas.toDataURL("image/jpeg").split(",")[1] ?? "";
  });
  await page.getByRole("toolbar").getByRole("button").first().tap();
  const chooser = page.waitForEvent("filechooser");
  await page.getByText("Image", { exact: true }).tap();
  const buffer = Buffer.from(photo, "base64");
  await (await chooser).setFiles([
    { name: "one.jpg", mimeType: "image/jpeg", buffer },
    { name: "two.jpg", mimeType: "image/jpeg", buffer },
  ]);
  await expect(page.locator('.satrain-prose img[src^="data:image/jpeg"]')).toHaveCount(2);
  await expect(page.locator(".satrain-upload-tray")).toHaveCount(0);
});

for (const moved of [0, 60]) {
  test(`EC-MOB-21 · a finger lifted ${moved ? "after it moved keeps what it reached" : "where it rested keeps the word it marked, whatever has slid under it"}`, async ({
    page,
  }) => {
    await open(page);
    // What an iPhone does, step by step: the word while the finger is down, then (on lifting) all as far as the finger.
    const got = await page.evaluate(async (dx) => {
      const root = document.activeElement
        ?.closest("body")
        ?.querySelector<HTMLElement>(".satrain-prose");
      const lines = root?.querySelectorAll(":scope > p");
      const p = lines?.[0];
      const text = p?.firstChild;
      const end = lines?.[lines.length - 1]?.firstChild;
      if (!p || !text || !end || !root) throw new Error("no text");
      const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
      const finger = (type: string, x: number) =>
        p.dispatchEvent(
          new PointerEvent(type, {
            pointerType: "touch",
            isPrimary: true,
            bubbles: true,
            clientX: x,
            clientY: 100,
          }),
        );
      finger("pointerdown", 60);
      root.focus({ preventScroll: true });
      getSelection()?.setBaseAndExtent(text, 2, text, 6);
      await wait(80);
      finger("pointerup", 60 + dx);
      getSelection()?.setBaseAndExtent(text, 2, end, 4);
      await wait(200);
      return getSelection()?.toString() ?? "";
    }, moved);
    if (moved) expect(got.length).toBeGreaterThan(100);
    else expect(got).toBe("plan");
  });
}

for (const sheet of ["", "&css=flat"])
  test(`EC-MOB-24 · no other rule gives the page back a finger that a grip keeps to itself${sheet ? " (flat sheet)" : ""}`, async ({
    page,
  }) => {
    await open(page, `?full&db${sheet}`);
    await text(page).getByText("8:30 AM", { exact: true }).tap();
    await expect(bar(page)).toBeVisible();
    await expect(page.locator(".satrain-table-grip").first()).toBeVisible();
    // Safari scrolls the page under a drag and ends it as soon as a grip's `touch-action` is anything else.
    const found = await page.evaluate(() => {
      const grips = new Set<Element>();
      const read = (rules: CSSRuleList): void => {
        for (const rule of rules) {
          if (rule instanceof CSSStyleRule && rule.style.touchAction === "none")
            for (const el of document.querySelectorAll(rule.selectorText)) grips.add(el);
          if ("cssRules" in rule) read(rule.cssRules as CSSRuleList);
        }
      };
      for (const one of document.styleSheets) read(one.cssRules);
      const lost = [...grips].filter((el) => getComputedStyle(el).touchAction !== "none");
      const touch = (of: string): string[] => [
        ...new Set(
          [...document.querySelectorAll(of)].map((el) => getComputedStyle(el).touchAction),
        ),
      ];
      return {
        // The handle of a cell, the bar above the keyboard and its handle; anything else that says so is asked as well.
        asked: [
          ".satrain-table-cell",
          ".satrain-mobile-toolbar",
          ".satrain-mobile-toolbar .satrain-grip",
        ].map((of) => [...document.querySelectorAll(of)].filter((el) => grips.has(el)).length > 0),
        lost: lost.map((el) => el.className),
        // A finger rests on these before it drags (EC-TBL-47, 49): a thumb that starts there scrolls.
        rested: touch(".satrain-table-grip, .satrain-table-add"),
      };
    });
    expect(found.asked).toEqual([true, true, true]);
    expect(found.rested).toEqual(["manipulation"]);
    expect(found.lost).toEqual([]);
  });

for (const [name, url] of [
  ["a table", "/database.html?view=table"],
  ["a board", "/database.html?view=board"],
  ["a list", "/database.html?view=list"],
  ["comments", "/comments.html"],
  ["a chat", "/chat.html"],
] as const)
  test(`EC-MOB-25 · nothing written in is small enough for Safari to zoom in on: ${name}`, async ({
    page,
  }) => {
    await page.goto(url);
    await expect(page.locator(".ProseMirror").first()).toBeVisible();
    if (url.includes("database")) await expect(page.locator(".satrain-db").first()).toBeVisible();
    if (name === "a table") {
      await page.locator(".satrain-db-td[data-cell='0:0']").first().tap();
      await expect(page.locator(".satrain-db-cell-input")).toBeFocused();
    }
    const small = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          "input:not([type=checkbox], [type=file]), textarea, select, [contenteditable=true]",
        ),
      ]
        .filter((el) => Number.parseFloat(getComputedStyle(el).fontSize) < 16)
        .map((el) => `${el.tagName} ${el.className}`),
    );
    expect(small).toEqual([]);
  });

/** From now on, every frame: by how many px the list covers the last line (0 when it does not). */
const watchCover = (page: Page): Promise<void> =>
  page.locator("body").evaluate((body) => {
    const seen: number[] = [];
    Object.assign(window, { __cover: seen });
    const look = (): void => {
      const list = body.querySelector(".satrain-dock-list:not([data-leaving])");
      const line = [...body.querySelectorAll("[contenteditable=true] > p")].at(-1);
      if (list && line)
        seen.push(
          Math.max(0, line.getBoundingClientRect().bottom - list.getBoundingClientRect().top),
        );
      requestAnimationFrame(look);
    };
    look();
  });
const cover = (page: Page): Promise<number[]> =>
  page.evaluate(() => (window as never as { __cover: number[] }).__cover);

for (const late of [false, true])
  test(`EC-MOB-01 touch: in no frame does a list cover the line it is typed in, also at the end of the page${late ? ", when the docked bar comes after it" : ""}`, async ({
    page,
  }) => {
    if (late)
      await page.route(/mobile-toolbar/, async (route) => {
        await new Promise((go) => setTimeout(go, 1500));
        await route.continue();
      });
    await page.goto("/look.html");
    const last = text(page).locator(":scope > p").last();
    await last.scrollIntoViewIfNeeded();
    await watchCover(page);
    await last.tap();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/");
    await expect(page.locator(".satrain-dock-list:not([data-leaving])")).toBeVisible();
    await expect(page.locator(".satrain-mobile-toolbar")).toBeAttached();
    await expect.poll(async () => (await cover(page)).length).toBeGreaterThan(30);
    expect((await cover(page)).filter((px) => px > 0)).toEqual([]);
  });

test("EC-MOB-23 the line stays clear when the page above it grows, and a finger that scrolls is left alone", async ({
  page,
}) => {
  await page.goto("/look.html");
  await page.addStyleTag({ content: "* { overflow-anchor: none }" });
  const line = text(page).locator(":scope > p").last();
  await line.scrollIntoViewIfNeeded();
  await line.tap();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const list = page.locator(".satrain-dock-list:not([data-leaving])");
  await expect(list).toBeVisible();
  const covered = async (): Promise<number> => {
    const [a, b] = [await line.boundingBox(), await list.boundingBox()];
    return a && b ? Math.max(0, a.y + a.height - b.y) : -1;
  };
  await expect.poll(covered).toBe(0);
  // Something above the editor gets its height late. Safari does not hold the page still then; Chromium is told not to.
  await page.evaluate(() => {
    const tall = document.createElement("div");
    tall.style.height = "240px";
    document.body.prepend(tall);
  });
  await expect.poll(covered).toBe(0);
  await page.evaluate(() => {
    document.body.dispatchEvent(new Event("touchmove", { bubbles: true }));
    window.scrollBy(0, -120);
  });
  await page.waitForTimeout(400);
  expect(await covered()).toBeGreaterThan(60);
  // The next letter brings it back.
  await page.keyboard.type("h");
  await expect.poll(covered).toBe(0);
});

test("EC-SEL-29 a tap in a selected block puts the caret where the finger is, and the next words go there", async ({
  page,
}) => {
  await open(page);
  const line = text(page).locator("> p").first();
  await line.tap({ position: { x: 160, y: 12 } }); // elsewhere than the next one, which is no double tap then
  await page.keyboard.press("Escape"); // a keyboard beside a touch screen: the block is selected
  await expect(line).toHaveClass(/block-selected|selectednode/);
  const before = (await line.textContent()) ?? "";
  await line.tap({ position: { x: 60, y: 12 } });
  await expect(line).not.toHaveClass(/block-selected|selectednode/);
  await page.keyboard.type("Q");
  await expect(line).toHaveText(/Q/);
  const at = ((await line.textContent()) ?? "").indexOf("Q");
  expect(at).toBeGreaterThan(0);
  expect(at).toBeLessThan(Math.min(before.length, 20));
});

test("EC-OVL-23 what a finger presses in a sheet or a list is 44 px high, and a sheet is filled to both sides", async ({
  page,
}) => {
  const small = (selector: string): Promise<string[]> =>
    page.locator(selector).evaluateAll((els) =>
      els
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 && (r.width < 43.5 || r.height < 43.5))
        .map((r) => `${r.width}x${r.height}`),
    );
  await page.goto("/look.html");
  await page.locator(".satrain-callout__icon").first().tap();
  await expect(page.locator(".satrain-dock .satrain-look__cell").first()).toBeVisible();
  await settled(page);
  expect(await small(".satrain-dock .satrain-look__cell")).toEqual([]);
  await page.keyboard.press("Escape");
  await text(page).locator("> p").first().tap();
  await page.keyboard.press("ControlOrMeta+Alt+k");
  await expect(page.locator(".satrain-palette-list [role=option]").first()).toBeVisible();
  await settled(page);
  expect(await small(".satrain-palette-list [role=option]")).toEqual([]);
  await page.goto("/?due");
  await page.locator(".satrain-due").first().tap();
  await settled(page);
  const month = await page.locator(".satrain-due-pop").boundingBox();
  const sheet = await page.locator(".satrain-dock").boundingBox();
  if (!month || !sheet) throw new Error("no box");
  const left = month.x - sheet.x;
  const right = sheet.x + sheet.width - month.x - month.width;
  expect(Math.abs(left - right)).toBeLessThanOrEqual(1);
});

test("EC-OVL-27 a sheet comes and goes with everything that is in it: it is empty on no frame", async ({
  page,
}) => {
  await page.goto("/look.html");
  await text(page).locator("> p").first().tap();
  await page.locator(".satrain-mobile-toolbar button").nth(1).tap();
  await expect(page.locator(".satrain-dock .satrain-menu-item").first()).toBeVisible();
  await settled(page);
  await page.evaluate(() => {
    const faint: number[] = [];
    Object.assign(window, { __faint: faint });
    const look = (): void => {
      const body = document.getElementsByClassName("satrain-dock-body").item(0);
      if (body) faint.push(Number(getComputedStyle(body).opacity));
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.touchscreen.tap(200, 40);
  await expect(page.locator(".satrain-dock-layer")).toHaveCount(0);
  const seen = await page.evaluate(() => (window as unknown as { __faint: number[] }).__faint);
  expect(seen.length).toBeGreaterThan(3);
  expect(Math.min(...seen)).toBe(1);
});

/** How many dots of the two pictures differ, more than smooth edges do. */
const difference = (page: Page, one: Buffer, two: Buffer): Promise<number> =>
  page.evaluate(
    async (sources) => {
      const dots = await Promise.all(
        sources.map(async (source) => {
          const image = new Image();
          image.src = `data:image/png;base64,${source}`;
          await image.decode();
          const canvas = new OffscreenCanvas(image.naturalWidth, image.naturalHeight);
          const context = canvas.getContext("2d");
          context?.drawImage(image, 0, 0);
          return context?.getImageData(0, 0, canvas.width, canvas.height).data ?? [];
        }),
      );
      const [a = [], b = []] = dots;
      let count = 0;
      for (let i = 0; i < a.length; i += 4) if (Math.abs((a[i] ?? 0) - (b[i] ?? 0)) > 3) count++;
      return count;
    },
    [one.toString("base64"), two.toString("base64")],
  );

for (const theme of ["light", "dark"] as const) {
  test(`EC-MOB-26 nothing on the page is readable through the bar or below it, ${theme}`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: theme });
    await page.goto("/look.html");
    await text(page).locator("> p").first().tap();
    await expect(bar(page)).toHaveAttribute("data-ready", "");
    await settled(page);
    const box = await bar(page).boundingBox();
    if (!box) throw new Error("no bar");
    const picture = () =>
      page.screenshot({
        clip: { x: box.x + 14, y: box.y + 3, width: box.width - 28, height: box.height - 6 },
      });
    // Whatever passes behind it, words, a table or a picture, the bar looks the same.
    const first = await picture();
    for (const selector of ["pre", "table", "figure img", ".satrain-callout"]) {
      await text(page)
        .locator(selector)
        .first()
        .evaluate((el, edge) => {
          window.scrollBy(0, Math.round(el.getBoundingClientRect().top - edge));
        }, box.y - 12);
      await settled(page);
      // WebKit draws the line under a sign a third of a pixel higher or lower, depending on the scroll: 64 dots.
      expect(await difference(page, first, await picture()), selector).toBeLessThan(100);
    }
    // Below it the page has faded out, down to the edge of the screen.
    const veil = await bar(page).evaluate((el) => {
      const style = getComputedStyle(el, "::after");
      const own = el.getBoundingClientRect();
      return own.bottom - Number.parseFloat(style.bottom) >= window.innerHeight - 1;
    });
    expect(veil).toBe(true);
  });
}

test("EC-MOB-29 a finger on a link of the contents goes to the heading to read on: no keyboard", async ({
  page,
}) => {
  await page.goto("/look.html");
  await expect(text(page)).toBeVisible();
  const heading = text(page).locator("h2", { hasText: "Notes for the curious" });
  await text(page).locator("nav.satrain-toc").getByText("Notes for the curious").tap();
  await expect(heading).toBeInViewport();
  await expect.poll(async () => (await heading.boundingBox())?.y ?? 0).toBeLessThan(200);
  await expect(text(page)).not.toBeFocused();
  await expect(bar(page)).toHaveCount(0);
});

test("EC-MOB-31 what a finger drags or presses marks no text in Safari either", async ({
  page,
}) => {
  await page.goto("/database.html");
  const cell = page.locator(".satrain-db-td").first();
  await expect(cell).toBeVisible();
  expect(
    await cell.evaluate((el) => getComputedStyle(el).getPropertyValue("-webkit-user-select")),
  ).toBe("none");
});

test("EC-MOB-32 EC-SEL-50 words marked under the docked bar glide clear above it", async ({
  page,
}) => {
  await open(page);
  const line = text(page).locator(":scope > p").nth(1);
  await line.tap();
  await expect(bar(page)).toBeVisible();
  // The page is moved until a line further down lies under the bar, and its words are marked, as a long press does it.
  const top = async () => (await bar(page).boundingBox())?.y ?? 0;
  const under = text(page).locator(":scope > p").nth(4);
  const y = (await under.boundingBox())?.y ?? 0;
  await page.evaluate((by) => window.scrollBy(0, by), y - (await top()) - 20);
  await expect
    .poll(async () => ((await under.boundingBox())?.y ?? 0) - (await top()))
    .toBeLessThan(30);
  const at = await under.evaluate((p) => {
    const e = window.__satrain?.["bare"];
    const from = e?.tiptap.view.posAtDOM(p, 0) ?? 0;
    e?.selection.set(from, from + 3);
    return from;
  });
  expect(at).toBeGreaterThan(0);
  const room = async (): Promise<number> => {
    const end = await page.evaluate(
      () => getSelection()?.getRangeAt(0).getBoundingClientRect().bottom ?? 0,
    );
    return (await top()) - end;
  };
  await expect.poll(room).toBeGreaterThanOrEqual(8);
  // All of it: the page stays (once the glide is over).
  const scrolled = () => page.evaluate(() => window.scrollY);
  let before = -1;
  await expect
    .poll(async () => {
      const was = before;
      before = await scrolled();
      return before === was;
    })
    .toBe(true);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+a");
  await expect
    .poll(() => page.evaluate(() => window.__satrain?.["bare"]?.selection.range().from))
    .toBe(0);
  await page.waitForTimeout(700);
  expect(await scrolled()).toBe(before);
});

test("EC-MOB-33 with nothing open the host of the menus is not on the page, and it comes with the first of them", async ({
  page,
}) => {
  await open(page);
  const host = page.locator(".satrain-portal");
  await expect(host).toHaveCount(1);
  await expect(host).toHaveCSS("display", "none");
  await text(page).locator(":scope > p").first().tap();
  await expect(bar(page)).toBeVisible();
  await expect(host).not.toHaveCSS("display", "none");
  await bar(page).getByRole("button").last().tap();
  await expect(bar(page)).toHaveCount(0);
  await expect(host).toHaveCSS("display", "none");
});

test("EC-MOB-35 the bar comes when the tap has landed, not under the finger", async ({ page }) => {
  await open(page);
  await text(page).locator(":scope > p").first().tap();
  await expect(bar(page)).toBeVisible();
  // What Safari tells the text when a tablet's own key hides the keyboard, and with the next touch.
  const tell = (type: string, pointer?: string) =>
    text(page).evaluate(
      (dom, [name, kind]) =>
        dom.dispatchEvent(
          kind
            ? new PointerEvent(name ?? "", { pointerType: kind, bubbles: true, isPrimary: true })
            : new FocusEvent(name ?? ""),
        ),
      [type, pointer] as const,
    );
  await tell("blur");
  await expect(bar(page)).toHaveCount(0);
  await tell("pointerdown", "touch");
  await tell("focus");
  await page.waitForTimeout(150);
  await expect(bar(page)).toHaveCount(0);
  // With no click after it, as after a long press, it comes by itself.
  await tell("pointerup", "touch");
  await expect(bar(page)).toBeVisible();
});

test("EC-MOB-36 the words after a typed `/` never add a line", async ({ page }) => {
  await open(page, "");
  await text(page).tap();
  await page.keyboard.type("Share the plan with everyone today ");
  const line = text(page).locator("p").first();
  const height = async () => (await line.boundingBox())?.height;
  const before = await height();
  await page.keyboard.type("/");
  await expect(line).toHaveClass(/is-searching/);
  expect(await height()).toBe(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  // They have exactly the rest of the line, and fade at its end.
  const rest = await line.evaluate((p) => {
    const typed = document.createRange();
    typed.selectNodeContents(p);
    const words = getComputedStyle(p, "::after");
    return {
      over:
        typed.getBoundingClientRect().right +
        Number.parseFloat(words.width) -
        p.getBoundingClientRect().right,
      mask: words.maskImage,
    };
  });
  expect(Math.abs(rest.over)).toBeLessThan(6);
  expect(rest.mask).toContain("gradient");
});
