import { expect, type Page, test } from "@playwright/test";
import { docSurface } from "./helpers.ts";

/** What a person does with a block once it is there: choose one in an empty item, turn it into another kind. */
type Json = Record<string, unknown>;
const p = (text: string): Json => ({ type: "paragraph", content: [{ type: "text", text }] });
const wrap = (type: string, ...content: Json[]): Json => ({ type, content });
const list = (kind: string, item: string, ...lines: string[]): Json =>
  wrap(kind, ...lines.map((l) => wrap(item, p(l))));

async function open(page: Page, ...content: Json[]): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(docSurface(page)).toBeVisible();
  await page.evaluate((json) => window.__satrain?.["doc"]?.setContent(json as never), {
    type: "doc",
    content,
  });
}

/** The page's own blocks: what each is and the words in it. */
const blocks = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    window.__satrain?.["doc"]?.tiptap.state.doc.forEach((n) => {
      const words: string[] = [];
      n.descendants((c) => {
        if (c.isTextblock) words.push(c.textContent);
      });
      out.push(`${n.type.name}: ${n.isTextblock ? n.textContent : words.join(",")}`);
    });
    return out;
  });

const line = (page: Page, text: string) =>
  docSurface(page)
    .locator("p")
    .filter({ hasText: new RegExp(`^${text}$`) })
    .first();

async function openMenu(page: Page, text: string): Promise<void> {
  const box = await line(page, text).boundingBox();
  if (!box) throw new Error(`no line ${text}`);
  await page.mouse.move(box.x + 10, box.y + box.height / 2);
  await page.mouse.move(box.x + 12, box.y + box.height / 2);
  await page.locator(".satrain-handle[data-ready] .satrain-grip").click();
}

test("EC-LST-15 a table chosen in an empty task takes its place, and undo gives the task back", async ({
  page,
}) => {
  await open(page, list("taskList", "taskItem", "one", "two"), p("after"));
  await line(page, "one").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/table");
  await page.getByRole("option", { name: "Table", exact: true }).click();
  await expect
    .poll(() => blocks(page).then((b) => b.map((x) => x.split(":")[0])))
    .toEqual(["taskList", "table", "taskList", "paragraph"]);
  expect((await blocks(page)).at(2)).toBe("taskList: two");
  await page.keyboard.press("ControlOrMeta+z");
  await expect
    .poll(() => blocks(page))
    .toEqual([expect.stringMatching(/^taskList: one,.*,two$/), "paragraph: after"]);
});

test("EC-BHV-37 selected lines turn into tasks together, and a quote into a callout with all its lines", async ({
  page,
}) => {
  await open(page, p("one"), p("two"), p("three"), wrap("blockquote", p("q1"), p("q2")));
  const from = await line(page, "one").boundingBox();
  const to = await line(page, "three").boundingBox();
  if (!from || !to) throw new Error("no lines");
  await page.mouse.move(from.x + 4, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(to.x + 20, to.y + 10, { steps: 6 });
  await page.mouse.up();
  await openMenu(page, "two");
  await page.getByRole("menuitem", { name: "Turn into" }).click();
  await page.getByRole("menuitemradio", { name: "To-do list" }).click();
  await expect.poll(() => blocks(page)).toEqual(["taskList: one,two,three", "blockquote: q1,q2"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => blocks(page)).toHaveLength(4);
  await openMenu(page, "q1");
  await page.getByRole("menuitem", { name: "Turn into" }).click();
  await page.getByRole("menuitemradio", { name: "Callout" }).click();
  await expect.poll(() => blocks(page).then((b) => b.at(-1))).toBe("callout: q1,q2");
});

test("EC-SEL-25 a selected table is tinted with its header, and a selected callout keeps its color", async ({
  page,
}) => {
  const cell = (type: string, text: string): Json => wrap(type, p(text));
  await open(
    page,
    p("one"),
    wrap(
      "table",
      wrap("tableRow", cell("tableHeader", "h")),
      wrap("tableRow", cell("tableCell", "c")),
    ),
    wrap("callout", p("note")),
  );
  const plain = await docSurface(page)
    .locator(".satrain-callout")
    .evaluate((e) => getComputedStyle(e).backgroundColor);
  await page.evaluate(() => {
    const editor = window.__satrain?.["doc"];
    editor?.focus();
    editor?.blocks.select(editor.blocks.list({ depth: 0 }).map((b) => b.id));
  });
  for (const part of ["th", "td"])
    await expect(docSurface(page).locator(part)).toHaveCSS("background-image", /linear-gradient/);
  // Blue over the color of a callout would be a third color: the frame around it says that it is selected.
  const callout = docSurface(page).locator(".satrain-callout");
  await expect(callout).toHaveCSS("background-color", plain);
  await expect(callout).toHaveCSS("background-image", "none");
  await expect(callout).toHaveCSS("outline-style", "solid");
});

test("EC-BHV-37 the last line on screen turned into a heading stays in sight", async ({ page }) => {
  await open(page, ...Array.from({ length: 60 }, (_, i) => p(`line ${i}`)));
  const height = await page.evaluate(() => window.innerHeight);
  await line(page, "line 40").evaluate((el) => {
    window.scrollBy(0, el.getBoundingClientRect().bottom - window.innerHeight + 8);
  });
  await openMenu(page, "line 40");
  await page.getByRole("menuitem", { name: "Turn into" }).click();
  await page.getByRole("menuitemradio", { name: "Heading 1" }).click();
  const heading = docSurface(page).locator("h1");
  await expect(heading).toHaveText("line 40");
  await expect
    .poll(async () => {
      const box = await heading.boundingBox();
      return box !== null && box.y + box.height <= height;
    })
    .toBe(true);
});

test("EC-LST-18 a task under a bullet: Shift-Tab and typing on at once, Tab back, Enter in an empty one", async ({
  page,
}) => {
  const under = (...tasks: string[]): Json => ({
    ...wrap("listItem", p("one"), list("taskList", "taskItem", ...tasks)),
  });
  await open(page, wrap("bulletList", under("two"), wrap("listItem", p("three"))));
  await line(page, "two").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type("!");
  await expect
    .poll(() => blocks(page))
    .toEqual(["bulletList: one", "taskList: two!", "bulletList: three"]);
  await page.keyboard.press("Tab");
  await expect.poll(() => blocks(page)).toEqual(["bulletList: one,two!,three"]);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("new");
  await expect
    .poll(() => blocks(page))
    .toEqual(["bulletList: one,two!", "taskList: new", "bulletList: three"]);
});
