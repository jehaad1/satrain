import { expect, type Page, test } from "@playwright/test";
import { docSurface, openIn, settled } from "./helpers.ts";

/** Shift with the arrows, over every kind of block, there and back: it never stops, jumps or lets go. */

const text = (words: string) => ({ type: "text", text: words });
const p = (words: string) => ({ type: "paragraph", content: [text(words)] });
const node = (type: string, content?: unknown, attrs?: unknown) => ({ type, content, attrs });
const cell = (words: string) => node("tableCell", [p(words)]);
const table = node("table", [
  node("tableRow", [cell("one"), cell("two")]),
  node("tableRow", [cell("six"), cell("ten")]),
]);
const rest = [
  node("taskList", [
    node("taskItem", [p("task"), node("bulletList", [node("listItem", [p("sub")])])], {
      checked: false,
    }),
    node("taskItem", [p("next")], { checked: false }),
  ]),
  node("horizontalRule"),
  node("bulletList", [node("listItem", [p("dot")])]),
  node("blockquote", [p("said")]),
  node("mathBlock", undefined, { latex: "a^2" }),
  node("callout", [p("note")]),
  node("toggle", [node("toggleSummary", [text("title")]), node("toggleContent", [p("hidden")])]),
  node("columns", [node("column", [p("left")]), node("column", [p("right")])]),
  table,
];
/** Code reads left to right on every page, so there the keys are the other way around in Arabic. */
const code = node("codeBlock", [text("code")]);

async function open(page: Page, content: readonly unknown[], arabic = false): Promise<void> {
  await page.goto("/");
  if (arabic) await openIn(page, "ar");
  await expect(docSurface(page)).toBeVisible();
  await expect(docSurface(page)).toHaveCSS("direction", arabic ? "rtl" : "ltr");
  await page.evaluate((json) => window.__satrain?.["doc"]?.setContent(json as never), {
    type: "doc",
    content,
  });
  await settled(page);
  // The rules of these keys come when somebody is in the editor.
  await docSurface(page).focus();
  await page.waitForLoadState("networkidle");
}

/** The caret in the middle of these words, as a click there puts it. */
async function clickIn(page: Page, words: string): Promise<void> {
  const line = docSurface(page).getByText(words, { exact: true });
  await line.scrollIntoViewIfNeeded();
  const at = await line.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const box = range.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  });
  await page.mouse.click(at.x, at.y);
  // The browser tells of its caret a moment later.
  await page.waitForFunction(() => {
    const view = window.__satrain?.["doc"]?.tiptap.view;
    const { focusNode, focusOffset } = getSelection() ?? {};
    return focusNode && view?.posAtDOM(focusNode, focusOffset ?? 0) === view?.state.selection.head;
  });
}

interface Now {
  readonly head: number;
  readonly anchor: number;
  readonly line: string;
  readonly words: string;
  readonly cells: boolean;
}
const now = (page: Page): Promise<Now> =>
  page.evaluate(() => {
    const state = window.__satrain?.["doc"]?.tiptap.state;
    if (!state) throw new Error("no editor");
    const { $head, head, anchor } = state.selection;
    return {
      head,
      anchor,
      line: $head.parent.textContent,
      words: state.doc.textContent,
      cells: "$anchorCell" in state.selection,
    };
  });

/** Presses a key until the selection's moving end is in this line, or nothing moves any more. */
async function until(page: Page, key: string, line: string): Promise<readonly number[]> {
  const heads = [(await now(page)).head];
  for (let i = 0; i < 160; i++) {
    await page.keyboard.press(key);
    await page.evaluate(() => new Promise(requestAnimationFrame));
    const { head, line: at } = await now(page);
    if (at === line && heads.at(-1) === head) break;
    heads.push(head);
    if (at === line && key.endsWith("n")) break;
  }
  expect((await now(page)).line, `${key}: ${heads.join(" ")}`).toBe(line);
  return heads;
}

for (const arabic of [false, true]) {
  // Arabic words, so that a line reads the way its page does.
  const first = arabic ? "الاول" : "first";
  const last = arabic ? "الاخير" : "last";
  const words = arabic
    ? JSON.parse(
        JSON.stringify(rest).replace(/"text":"([a-z]+)"/g, (_m, w: string) => {
          const letters = [...w].map((c) => "ابتثجحخدذرزسشصضطظعغفقكلمنه"[c.charCodeAt(0) - 97]);
          return `"text":"${letters.join("")}"`;
        }),
      )
    : rest;
  const where = arabic ? "an Arabic page" : "an English page";

  test(`EC-SEL-51 EC-SEL-56 Shift with the arrows selects from the first line to the last and back, over every block: ${where}`, async ({
    page,
    browserName,
  }) => {
    // Firefox selects in the order of the text, whichever way the page reads.
    const left = arabic && browserName !== "firefox";
    const [on, back] = left ? ["ArrowLeft", "ArrowRight"] : ["ArrowRight", "ArrowLeft"];
    await open(
      page,
      [p(first), ...(words as readonly unknown[]), ...(arabic ? [] : [code]), p(last)],
      arabic,
    );
    const before = (await now(page)).words;
    await clickIn(page, first);
    const { anchor } = await now(page);

    const there = await until(page, `Shift+${on}`, last);
    expect(there, "each press goes on").toEqual([...there].sort((a, b) => a - b));
    expect((await now(page)).anchor).toBe(anchor);
    const home = await until(page, `Shift+${back}`, first);
    expect(home, "each press comes back").toEqual([...home].sort((a, b) => b - a));

    await clickIn(page, first);
    const down = await until(page, "Shift+ArrowDown", last);
    expect(down).toEqual([...down].sort((a, b) => a - b));
    expect((await now(page)).words, "nothing is written into the page").toBe(before);
    expect((await now(page)).cells).toBe(false);
  });
}

test("EC-SEL-52 a selection that goes on from code into the next line changes no word of the page", async ({
  page,
}) => {
  await open(page, [p("first"), node("codeBlock", [text("code")]), p("last")]);
  await clickIn(page, "code");
  await until(page, "Shift+ArrowRight", "last");
  await page.waitForTimeout(200);
  expect((await now(page)).words).toBe("firstcodelast");
  await expect(docSurface(page).locator("p .satrain-code__tools")).toHaveCount(0);

  await clickIn(page, "code");
  await page.mouse.down();
  const end = await docSurface(page).getByText("last", { exact: true }).boundingBox();
  if (!end) throw new Error("no last line");
  await page.mouse.move(end.x + 12, end.y + end.height / 2, { steps: 8 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  expect((await now(page)).words).toBe("firstcodelast");
});

for (const arabic of [false, true])
  test(`EC-TBL-44 Shift with the arrows goes to the cell that is there, and at the edge of a table keeps the cells: ${arabic ? "an Arabic" : "an English"} page`, async ({
    page,
  }) => {
    await open(page, [p("first"), table, p("last")], arabic);
    // Words that read left to right in both: the columns go the way of the page.
    for (const [key, from, words] of [
      [arabic ? "ArrowLeft" : "ArrowRight", "one", ["one", "two"]],
      [arabic ? "ArrowRight" : "ArrowLeft", "two", ["one", "two"]],
      ["ArrowDown", "one", ["one", "six"]],
      ["ArrowUp", "six", ["one", "six"]],
    ] as const) {
      await clickIn(page, from);
      for (let i = 0; i < 8; i++) await page.keyboard.press(`Shift+${key}`);
      expect((await now(page)).cells, `${key} from ${from}`).toBe(true);
      await expect(docSurface(page).locator(".selectedCell")).toHaveText([...words]);
    }
  });

test("EC-TBL-43 words are selected from above into a table, or over it, and taken away: the editor goes on", async ({
  page,
}) => {
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  for (const end of ["ten", "last"]) {
    await open(page, [p("first"), p("more words before the table"), table, p("last")]);
    await clickIn(page, "ten"); // its tools are open
    await expect(page.locator(".satrain-table-grip").first()).toBeAttached();
    await clickIn(page, "first");
    await page.keyboard.down("Shift");
    await clickIn(page, end);
    await page.keyboard.up("Shift");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("!");
    await expect(docSurface(page)).toContainText("fi");
    await expect(docSurface(page)).toContainText("!");
    await expect(docSurface(page).locator("table")).toHaveCount(0);
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(docSurface(page).locator("table")).toHaveCount(1);
  }
  expect(failures).toEqual([]);
});
