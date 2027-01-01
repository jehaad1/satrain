import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { box, caretAtEnd, docSurface, openIn, pick, settled } from "./helpers.ts";

const table = (page: Page) => docSurface(page).locator("table").first();
const rowGrip = (page: Page, i: number) =>
  page.locator('.satrain-table-grip[data-axis="row"]').nth(i);
const colGrip = (page: Page, i: number) =>
  page.locator('.satrain-table-grip[data-axis="column"]').nth(i);
const addHandle = (page: Page, axis: "row" | "column") =>
  page.locator(`.satrain-table-add[data-axis="${axis}"]`);

/** Cell texts of the first table, row by row, read from the document. */
const grid = (page: Page) =>
  page.evaluate(() => {
    const e = window.__satrain?.["doc"];
    const rows: string[][] = [];
    let found = false;
    e?.tiptap.state.doc.descendants((n) => {
      if (n.type.name === "table" && !found) {
        found = true;
        n.forEach((r) => {
          rows.push(r.children.map((c) => c.textContent));
        });
      }
      return !found;
    });
    return rows;
  });

/** Hover a cell so the grips show up for the table. */
async function reveal(page: Page): Promise<void> {
  await table(page).locator("td").first().hover();
  await expect(rowGrip(page, 0)).toBeVisible();
}

/** Drag from the center of `from` to the center of `to` in a few steps. */
async function dragBetween(
  page: Page,
  from: ReturnType<Page["locator"]>,
  to: ReturnType<Page["locator"]>,
) {
  const a = await box(from);
  const b = await box(to);
  await page.mouse.move(a.left + a.width / 2, a.top + a.height / 2);
  await page.mouse.down();
  await page.mouse.move((a.left + b.left) / 2 + a.width / 2, (a.top + b.top) / 2 + a.height / 2, {
    steps: 4,
  });
  await page.mouse.move(b.left + b.width / 2, b.top + b.height / 2, { steps: 4 });
  await page.mouse.up();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto("/?table");
  await expect(table(page)).toBeVisible();
});

test("EC-TBL-22 hovering a table shows a grip per row and column and the add handles", async ({
  page,
}) => {
  await reveal(page);
  await expect(page.locator('.satrain-table-grip[data-axis="row"]')).toHaveCount(3);
  await expect(page.locator('.satrain-table-grip[data-axis="column"]')).toHaveCount(3);
  await expect(addHandle(page, "row")).toHaveCount(1);
  await expect(addHandle(page, "column")).toHaveCount(1);
  // The row grips line up with their rows.
  const row = await box(table(page).locator("tr").nth(1));
  const grip = await box(rowGrip(page, 1));
  expect(Math.abs(grip.top - row.top)).toBeLessThan(2);
  expect(grip.right).toBeLessThanOrEqual((await box(table(page))).left);
});

test("EC-HND-06 the block handle of a table sits beside its first row, clear of the row grips, wherever the pointer is", async ({
  page,
}) => {
  const cell = table(page).locator("td").last();
  const c = await box(cell);
  await page.mouse.move(c.left + 12, c.top + c.height / 2, { steps: 4 });
  const grip = page.locator(".satrain-handle .satrain-btn").last();
  await expect(grip).toBeVisible();
  const t = await box(table(page));
  // On a slow machine the pointer rests on the block above for long enough: the handle is there first, then comes along.
  await expect
    .poll(async () => (await box(page.locator(".satrain-handle"))).top)
    .toBeGreaterThanOrEqual(t.top);
  await settled(page);
  const h = await box(page.locator(".satrain-handle"));
  const firstRowGrip = await box(rowGrip(page, 0));
  expect(h.top).toBeGreaterThanOrEqual(t.top);
  expect(Math.abs(h.top + h.bottom - firstRowGrip.top - firstRowGrip.bottom)).toBeLessThan(4);
  expect(h.right).toBeLessThanOrEqual(firstRowGrip.left);
});

test("EC-TBL-22 dragging a row grip reorders the rows in one undo step", async ({ page }) => {
  await reveal(page);
  await dragBetween(page, rowGrip(page, 2), rowGrip(page, 1));
  await expect
    .poll(async () => (await grid(page)).map((r) => r[0]))
    .toEqual(["Feature", "Media", "Tables"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect
    .poll(async () => (await grid(page)).map((r) => r[0]))
    .toEqual(["Feature", "Tables", "Media"]);
});

test("EC-TBL-22 dragging a column grip reorders the columns; Esc cancels the gesture", async ({
  page,
}) => {
  await reveal(page);
  await dragBetween(page, colGrip(page, 0), colGrip(page, 2));
  await expect.poll(async () => (await grid(page))[0]).toEqual(["Status", "Notes", "Feature"]);
  // Cancel: start dragging back, press Esc, nothing moves.
  const a = await box(colGrip(page, 2));
  await page.mouse.move(a.left + 4, a.top + 4);
  await page.mouse.down();
  await page.mouse.move(a.left - 120, a.top + 4, { steps: 5 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect((await grid(page))[0]).toEqual(["Status", "Notes", "Feature"]);
});

test("EC-TBL-23 a grip click opens the line menu; colors, header column and delete work", async ({
  page,
}) => {
  await reveal(page);
  await rowGrip(page, 1).click();
  const menu = page.getByRole("menu", { name: "Row 2 options" });
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitemradio", { name: "Blue", exact: true }).click();
  await expect(table(page).locator('tr:nth-child(2) [data-bg="blue-bg"]')).toHaveCount(3);
  await expect(table(page).locator('tr:nth-child(1) [data-bg="blue-bg"]')).toHaveCount(0);
  // The editor kept focus: typing continues in the document.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(table(page).locator('[data-bg="blue-bg"]')).toHaveCount(0);

  await colGrip(page, 0).click();
  await page
    .getByRole("menu", { name: "Column 1 options" })
    .getByRole("menuitemcheckbox", { name: "Header column" })
    .click();
  await expect(table(page).locator("tr:nth-child(2) th")).toHaveCount(1);

  await rowGrip(page, 2).click();
  await page.getByRole("menuitem", { name: "Delete row" }).click();
  await expect.poll(async () => (await grid(page)).length).toBe(2);
});

test("EC-TBL-23 the handle of the cell with the caret colors that cell", async ({ page }) => {
  await table(page).locator("td").nth(1).click();
  await page.getByRole("button", { name: "Cell options" }).click();
  await page.getByRole("menuitemradio", { name: "Green" }).click();
  await expect(table(page).locator('[data-bg="green-bg"]')).toHaveCount(1);
  await expect(table(page).locator("td").nth(1)).toHaveAttribute("data-bg", "green-bg");
  await page.keyboard.type("x"); // focus came back to the cell
  await expect(table(page).locator("td").nth(1)).toContainText("x");
});

test("EC-TBL-24 the + handles add a row or column on click, several on drag, and drag back removes empty ones", async ({
  page,
  browserName,
}) => {
  // The table with its new row, and the handle under it. Out of the window the mouse of Playwright's Firefox loses its
  // button and stands at 0,-85, so there the window is as wide as the drag is long.
  await page.setViewportSize({ width: browserName === "firefox" ? 2000 : 1200, height: 1200 });
  await reveal(page);
  await addHandle(page, "row").click();
  await expect.poll(async () => (await grid(page)).length).toBe(4);
  await reveal(page);
  const h = await box(addHandle(page, "column"));
  const unit = (await box(table(page))).width / 3;
  await page.mouse.move(h.left + h.width / 2, h.top + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.left + unit * 2.6, h.top + h.height / 2, { steps: 8 });
  await expect(page.locator(".satrain-table-ghost")).toBeVisible();
  await page.mouse.up();
  await expect.poll(async () => (await grid(page))[0]?.length).toBe(6); // 3 + round(2.6) = 3 new columns
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await grid(page))[0]?.length).toBe(3); // one drag = one undo step

  // Dragging an edge back removes only empty lines: the new empty row goes, "Media" stays.
  await table(page).locator("tr").last().scrollIntoViewIfNeeded();
  // Not the wheel: WebKit drops the first turn right after a scroll made by code, and the handle stays off the window.
  await page.evaluate(() => window.scrollBy(0, 200));
  await reveal(page);
  await settled(page);
  const r = await box(addHandle(page, "row"));
  await page.mouse.move(r.left + 20, r.top + r.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.left + 20, r.top - 90, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await grid(page)).length).toBe(3);
  expect((await grid(page))[2]?.[0]).toBe("Media");
});

test("EC-TBL-25 Mod-Alt-Shift-Arrow moves the row or column with the caret", async ({ page }) => {
  await table(page).locator("td").first().click();
  await expect
    .poll(() => page.evaluate(() => window.getSelection()?.anchorNode !== null))
    .toBe(true);
  await page.keyboard.press("ControlOrMeta+Alt+Shift+ArrowDown");
  await expect
    .poll(async () => (await grid(page)).map((r) => r[0]))
    .toEqual(["Feature", "Media", "Tables"]);
});

test("EC-TBL-26 merge, split and rich text inside a cell", async ({ page }) => {
  const cell = table(page).locator("td").first();
  await cell.dblclick({ position: { x: 30, y: 20 } }); // selects the word "Tables"
  await expect
    .poll(() => page.evaluate(() => window.__satrain?.["doc"]?.selection.get().text ?? ""))
    .toBe("Tables");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(cell.locator("strong")).toHaveText("Tables");
  await page.keyboard.press("ControlOrMeta+i");
  await expect(cell.locator("strong em, em strong")).toHaveCount(1);

  // Merge the two body cells of the first body row through the toolbar, then split them again. A cell selection
  // by keyboard: caret at the end of the cell, then Shift+Arrow across the border.
  await caretAtEnd(cell.locator("p"));
  await expect
    .poll(() =>
      page.evaluate(() => window.__satrain?.["doc"]?.tiptap.state.selection.$from.parentOffset),
    )
    .toBe(6);
  await page.keyboard.press("Shift+ArrowRight");
  await expect(table(page).locator(".selectedCell")).toHaveCount(2);
  await page.locator(".satrain-table-tools").getByRole("button", { name: "Merge cells" }).click();
  await expect(table(page).locator("tr").nth(1).locator("td")).toHaveCount(2);
  await expect(
    table(page).locator("tr").nth(1).locator("td").first().locator("strong"),
  ).toHaveCount(1);
  await page.locator(".satrain-table-tools").getByRole("button", { name: "Split cell" }).click();
  await expect(table(page).locator("tr").nth(1).locator("td")).toHaveCount(3);
});

test("EC-TBL-27 the table ui switches off per editor (?table-plain keeps the table, drops the grips)", async ({
  page,
}) => {
  await page.goto("/?table&grips=off");
  await expect(table(page)).toBeVisible();
  await table(page).locator("td").first().hover();
  await expect(page.locator(".satrain-table-grip")).toHaveCount(0);
  await expect(page.locator(".satrain-table-add")).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  for (const lang of ["en", "ar"] as const) {
    test(`EC-TBL-22 grips are accessible and legible ${theme}/${lang}`, async ({ page }) => {
      await pick(page, "Theme", theme);
      await openIn(page, lang);
      await reveal(page);
      await rowGrip(page, 1).click();
      await page.getByRole("menu").waitFor();
      await settled(page);
      const results = await new AxeBuilder({ page })
        .include(".pg-doc")
        .include(".satrain-table-grips")
        .include(".satrain-menu")
        .disableRules(["region"])
        .analyze();
      expect(results.violations).toEqual([]);
      if (lang === "ar") {
        // In RTL the row grips sit at the right edge of the table.
        expect((await box(rowGrip(page, 0))).left).toBeGreaterThanOrEqual(
          (await box(table(page))).right,
        );
      }
      mkdirSync(".screenshots/table-grips", { recursive: true });
      await page.screenshot({ path: `.screenshots/table-grips/table-grips-${theme}-${lang}.png` });
    });
  }
}

test("EC-SRT-03 EC-SRT-11 a column grip menu sorts the rows (header stays), one undo, announced", async ({
  page,
}) => {
  const before = await grid(page);
  const data = before.slice(1);
  const expected = [...data].sort((a, b) =>
    (a[0] ?? "").localeCompare(b[0] ?? "", "en", { numeric: true }),
  );
  await reveal(page);
  await colGrip(page, 0).click();
  const menu = page.getByRole("menu", { name: "Column 1 options" });
  await expect(menu.getByRole("menuitem", { name: "Sort A → Z", exact: true })).toBeVisible();
  await menu.getByRole("menuitem", { name: "Sort A → Z", exact: true }).click();
  expect((await grid(page))[0]).toEqual(before[0]); // the header row stays on top
  expect((await grid(page)).slice(1)).toEqual(expected);
  await page.keyboard.press("ControlOrMeta+z");
  expect(await grid(page)).toEqual(before); // one undo step restores the order
  await colGrip(page, 0).click();
  await page
    .getByRole("menu", { name: "Column 1 options" })
    .getByRole("menuitem", { name: "Sort Z → A" })
    .click();
  expect((await grid(page)).slice(1)).toEqual([...expected].reverse());
});

test("EC-SRT-13 rows sort by one column, then by another, in one undo step", async ({ page }) => {
  const before = await grid(page);
  await table(page).locator("td").first().click();
  // The browser reports the new caret a moment after the click; the command reads the table from it.
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__satrain?.["doc"]?.tiptap.state.selection.$from.node(1)?.type.name,
      ),
    )
    .toBe("table");
  await page.evaluate(() => {
    const e = window.__satrain?.["doc"];
    e?.commands.sortTable({
      column: 0,
      direction: "asc",
      thenBy: [{ column: 1, direction: "asc" }],
    });
  });
  const after = await grid(page);
  expect(after[0]).toEqual(before[0]);
  const firsts = after.slice(1).map((r) => r[0] ?? "");
  expect(firsts).toEqual([...firsts].sort((a, b) => a.localeCompare(b, "en", { numeric: true })));
  await page.evaluate(() => window.__satrain?.["doc"]?.commands.undo());
  expect(await grid(page)).toEqual(before);
});

test.describe("EC-TBL-37 the page moves under a pointer that rests", () => {
  const near = (page: Page, axis: "row" | "column"): Promise<number[]> =>
    page
      .locator(`.satrain-table-grip[data-axis="${axis}"]`)
      .evaluateAll((all) => all.flatMap((el, i) => (el.hasAttribute("data-near") ? [i] : [])));
  /** Something above the table grows, as a picture does that has arrived: in the text, or in the page around the editor. */
  const grow = (page: Page, by: number, where: "text" | "page"): Promise<void> =>
    page.evaluate(
      ([px, inside]) => {
        const id = "grown";
        const style =
          document.getElementById(id) ??
          document.head.appendChild(Object.assign(document.createElement("style"), { id }));
        style.textContent = inside
          ? `.ProseMirror > :first-child { padding-block-end: ${px}px }`
          : `body::before { content: ""; display: block; block-size: ${px}px }`;
      },
      [by, where === "text"] as const,
    );
  test.beforeEach(async ({ page }) => {
    await table(page).evaluate((el) => el.scrollIntoView({ block: "center" }));
    // Where what grows is in sight itself, the browser does not hold the page in its place.
    await page.addStyleTag({ content: "* { overflow-anchor: none }" });
  });
  const cell = (page: Page, row: number, column: number): Locator =>
    table(page).locator("tr").nth(row).locator("th,td").nth(column);

  for (const where of ["text", "page"] as const) {
    test(`a cell that was pressed keeps its handles, whatever comes under the pointer (${where})`, async ({
      page,
    }) => {
      await cell(page, 1, 1).click();
      await expect(page.locator(".satrain-table-cell")).toBeVisible();
      for (const by of [44, 90, 250]) {
        const before = await box(cell(page, 1, 1));
        await grow(page, by, where);
        expect((await box(cell(page, 1, 1))).top, "the page moved").toBeGreaterThan(
          before.top + 20,
        );
        await page.waitForTimeout(200);
        await expect(page.locator(".satrain-table-cell")).toBeVisible();
        expect(await near(page, "row")).toEqual([1]);
        expect(await near(page, "column")).toEqual([1]);
        const handle = await box(page.locator(".satrain-table-cell"));
        const at = await box(cell(page, 1, 1));
        expect(handle.top + handle.height / 2).toBeGreaterThan(at.top);
        expect(handle.top + handle.height / 2).toBeLessThan(at.bottom);
      }
      // As soon as the pointer goes on, the tools go with it.
      const other = await box(cell(page, 2, 0));
      await page.mouse.move(other.left + 20, other.top + 8);
      await expect.poll(() => near(page, "row")).toEqual([2]);
    });

    test(`with nothing pressed the handles are those of the line that is under it now (${where})`, async ({
      page,
    }) => {
      const words = (await grid(page)).map((r) => r[0]);
      const row = await box(cell(page, 2, 0));
      await page.mouse.move(row.left + 30, row.top + row.height / 2);
      await expect.poll(() => near(page, "row")).toEqual([2]);
      await grow(page, row.height, where);
      await expect.poll(() => near(page, "row")).toEqual([1]);
      await page.locator('.satrain-table-grip[data-axis="row"][data-near]').click();
      await page.getByRole("menuitem", { name: "Delete row" }).click();
      await expect
        .poll(async () => (await grid(page)).map((r) => r[0]))
        .toEqual([words[0], words[2]]);
    });
  }

  test("a pointer that goes on while the tools load finds them at its line", async ({ page }) => {
    await page.route(/table-grips(-[\w-]+\.js|\.tsx)/, async (route) => {
      await new Promise((done) => setTimeout(done, 700));
      await route.continue();
    });
    await page.goto("/?table");
    for (const [r, c] of [
      [0, 0],
      [1, 0],
      [2, 1],
    ] as const) {
      const at = await box(cell(page, r, c));
      await page.mouse.move(at.left + 20, at.top + at.height / 2);
    }
    await expect.poll(() => near(page, "row")).toEqual([2]);
    expect(await near(page, "column")).toEqual([1]);
  });
});

for (const dir of ["ltr", "rtl"] as const)
  test(`EC-TBL-38 Shift and a second handle selects the columns between; they are dragged together (${dir})`, async ({
    page,
  }) => {
    if (dir === "rtl")
      await page.evaluate(() =>
        window.__satrain?.["doc"]?.setContent({
          type: "doc",
          content: [
            {
              type: "table",
              attrs: { dir: "rtl" },
              content: [0, 1].map((r) => ({
                type: "tableRow",
                content: ["ا", "ب", "ج", "د"].map((t) => ({
                  type: "tableCell",
                  content: [{ type: "paragraph", content: [{ type: "text", text: `${t}${r}` }] }],
                })),
              })),
            },
          ],
        }),
      );
    await reveal(page);
    const before = await grid(page);
    const last = (before[0]?.length ?? 0) - 1;
    await colGrip(page, 0).click();
    await page.keyboard.press("Escape");
    await colGrip(page, 1).click({ modifiers: ["Shift"] });
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(table(page).locator(".selectedCell")).toHaveCount(before.length * 2);
    await dragBetween(page, colGrip(page, 0), colGrip(page, last));
    const [a, b] = [0, 1].map((c) => before.map((r) => r[c]));
    const after = await grid(page);
    expect(after.map((r) => r[last - 1])).toEqual(a);
    expect(after.map((r) => r[last])).toEqual(b);
    await page.keyboard.press("ControlOrMeta+z");
    expect(await grid(page)).toEqual(before);
  });

for (const columns of [3, 12])
  test(`EC-TBL-15 the header row stays in sight, its handles with it, and the caret never goes under it (${columns} columns)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1000, height: 600 });
    await page.evaluate((n) => {
      const text = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });
      const rows = Array.from({ length: 31 }, (_, r) => ({
        type: "tableRow",
        content: Array.from({ length: n }, (_, c) => ({
          type: r ? "tableCell" : "tableHeader",
          ...(n > 3 ? { attrs: { colwidth: [140] } } : {}),
          content: [text(r ? `R${r}C${c}` : `Head ${c}`)],
        })),
      }));
      const lines = Array.from({ length: 30 }, (_, i) => text(`Line ${i}`));
      window.__satrain?.["doc"]?.setContent({
        type: "doc",
        content: [{ type: "table", content: rows }, ...lines],
      });
    }, columns);
    test.skip(
      !(await page.evaluate(() => CSS.supports("animation-timeline: view()"))),
      "no view timelines in this browser",
    );
    const head = table(page).locator("th").first();
    const cell = table(page)
      .locator("td")
      .filter({ hasText: /^R14C0$/ });
    const top = await box(table(page));
    await page.mouse.move(top.left + 60, 300);
    const past = async (by: number): Promise<void> => {
      await page.evaluate((y) => window.scrollTo(0, y), by);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(by, -1);
    };
    for (const by of [40, 200, 437]) {
      await past(top.top + by);
      await expect.poll(async () => Math.abs((await box(head)).top)).toBeLessThan(1);
    }
    const strip = await box(head);
    await page.mouse.move(strip.left + 60, strip.top + strip.height / 2, { steps: 3 });
    await expect(page.locator(".satrain-table-grip[data-near]").first()).toHaveAccessibleName(
      "Row 1 options",
    );
    await cell.click();
    for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowUp");
    const caret = () =>
      page.evaluate(() => window.getSelection()?.getRangeAt(0).getBoundingClientRect().top ?? -1);
    await expect.poll(caret).toBeGreaterThanOrEqual(strip.height);
    // It leaves with the table.
    await past(top.top + top.height + 10);
    const page2 = await box(table(page));
    expect(page2.bottom).toBeLessThan(0);
  });

test("EC-TBL-39 a cell: what it cannot hold is not offered, a callout goes in, and nothing hangs out or leaves a band below", async ({
  page,
}) => {
  const cell = table(page).locator("td").first();
  await cell.click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("/");
  const option = (name: string) => page.getByRole("option", { name, exact: true });
  await expect(option("Callout")).toBeVisible();
  for (const name of ["Database", "Board", "Chart", "Table", "Columns"])
    await expect(option(name)).toHaveCount(0);
  await page.keyboard.type("callout");
  await expect(option("Quote")).toHaveCount(0); // the list has come down to the callout
  await expect(option("Callout")).toBeVisible();
  await page.keyboard.press("Enter");
  const callout = cell.locator(".satrain-callout");
  await expect(callout).toBeVisible();
  const inside = await box(callout);
  const outside = await box(cell);
  // As much room below the callout as above it.
  expect(outside.bottom - inside.bottom).toBeLessThanOrEqual(inside.top - outside.top + 2);
  // The hint is one line, cut where the callout ends.
  const line = callout.locator("p");
  expect(await line.evaluate((p) => p.scrollHeight - p.clientHeight)).toBeLessThanOrEqual(1);
  expect(await line.evaluate((p) => getComputedStyle(p, "::before").whiteSpace)).toBe("nowrap");
});

test("EC-TBL-40 a range that the browser draws over cells (a phone's own handles) takes the cells: no key tears the table", async ({
  page,
}) => {
  const before = await grid(page);
  const [a, b] = [
    table(page).locator("td p").nth(0),
    table(page).locator("tr").nth(2).locator("p").nth(1),
  ];
  await a.click();
  const draw = async (): Promise<void> =>
    a.evaluate(
      (from, to) => {
        const range = [from.firstChild, to?.firstChild];
        if (range[0] && range[1]) getSelection()?.setBaseAndExtent(range[0], 1, range[1], 1);
      },
      await b.elementHandle(),
    );
  for (const key of ["Backspace", "Delete", "x", "ControlOrMeta+x"]) {
    await draw();
    const cells = table(page).locator(".selectedCell");
    await expect(cells).toHaveCount(4);
    await page.keyboard.press(key);
    // The rules of Backspace may still be on their way: the key is played when they are here.
    const emptied = async (): Promise<number> =>
      (await grid(page)).flat().filter((text) => text === "" || text === "x").length;
    await expect.poll(emptied).toBe(4);
    const now = await grid(page);
    expect(now.map((row) => row.length)).toEqual(before.map((row) => row.length));
    expect(
      now.flat().filter((text, i) => text !== before.flat()[i] && !["", "x"].includes(text)),
    ).toEqual([]);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => grid(page)).toEqual(before);
  }
});

for (const rtl of [false, true])
  test(`EC-TBL-45 EC-TBL-51 a word typed or composed over cells stands in the first of them, and one undo takes it back (${rtl ? "right to left" : "left to right"})`, async ({
    page,
    browserName,
  }) => {
    if (rtl) {
      await openIn(page, "ar");
      await expect(docSurface(page)).toHaveCSS("direction", "rtl");
    }
    const before = await grid(page);
    const cell = (row: number, column: number) =>
      table(page).locator("tr").nth(row).locator("td, th").nth(column);
    const typed = before.map((line, r) =>
      line.map((text, c) => (r > 1 || c > 1 ? text : r + c === 0 ? "hello" : "")),
    );
    const keys = () => page.keyboard.type("hello", { delay: 40 });
    /** As an input method does: the word grows while it is composed, then it is taken. */
    const compose = async (): Promise<void> => {
      const cdp = await page.context().newCDPSession(page);
      for (const text of ["h", "hel", "hello"]) {
        // The key comes first, marked as taken by the input method.
        await cdp.send("Input.dispatchKeyEvent", {
          type: "rawKeyDown",
          windowsVirtualKeyCode: 229,
          key: "Process",
        });
        await cdp.send("Input.imeSetComposition", {
          text,
          selectionStart: text.length,
          selectionEnd: text.length,
        });
        await page.waitForTimeout(60);
      }
      await cdp.send("Input.insertText", { text: "hello" });
      await cdp.detach();
    };
    const ends = [cell(0, 0), cell(1, 1), cell(0, 1), cell(1, 0)] as const;
    for (const write of browserName === "chromium" ? [keys, compose] : [keys])
      for (const [from, to] of [
        [ends[0], ends[1]],
        [ends[1], ends[0]],
        [ends[2], ends[3]],
        [ends[3], ends[2]],
      ] as const) {
        await dragBetween(page, from, to);
        await expect(table(page).locator(".selectedCell")).toHaveCount(4);
        await write();
        await expect.poll(() => grid(page)).toEqual(typed);
        await page.keyboard.press("ControlOrMeta+z");
        await expect.poll(() => grid(page)).toEqual(before);
      }
  });
