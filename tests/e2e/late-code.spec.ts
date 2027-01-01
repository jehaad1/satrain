import { expect, type Page } from "@playwright/test";
import { test } from "./test.ts";

/** The code of one part takes this long to arrive. */
const LATE = 2500;
const PARTS = {
  keys: /behaviors\/late-keys\.ts/,
  comments: /comments\/save\.ts/,
  equation: /math\/late\.ts/,
  media: /media\/driver\.ts/,
  journal: /journal\/system\.ts/,
  moves: /placement\/late\.ts/,
  paste: /paste\/pipeline\.ts/,
  uploads: /uploads\/desk\.ts/,
};

async function open(page: Page, part: keyof typeof PARTS, url = "/", id = "doc"): Promise<void> {
  await page.route(PARTS[part], async (route) => {
    await new Promise((done) => setTimeout(done, LATE));
    await route.continue().catch(() => undefined);
  });
  await page.goto(url);
  await page.waitForFunction((name) => window.__satrain?.[name]?.isMounted, id);
}
const prose = (page: Page) => page.locator(".satrain-prose[contenteditable=true]").first();
const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
/** Put these lines into the page and the caret into one of them; from here the code is asked for. */
async function lines(page: Page, content: object[], line: string, end = false): Promise<void> {
  await page.evaluate(
    ([blocks, wanted, last]) => {
      const editor = window.__satrain?.["doc"];
      editor?.setContent({ type: "doc", content: blocks } as never);
      let at = 0;
      editor?.tiptap.state.doc.descendants((node, pos) => {
        if (node.isTextblock && node.textContent === wanted)
          at = last ? pos + 1 + node.content.size : pos + 1;
      });
      editor?.focus();
      editor?.tiptap.commands.setTextSelection(at);
    },
    [content, line, end] as const,
  );
}
/** The text of every line of the page. */
const texts = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    window.__satrain?.["doc"]?.tiptap.state.doc.descendants((node) => {
      if (node.isTextblock) out.push(node.textContent);
    });
    return out;
  });
const three = [p("one"), p("two"), p("three")];

test.describe("EC-BHV-34 keys whose rules take seconds to arrive", () => {
  test("Backspace at the start of a line, and the words behind it", async ({ page }) => {
    await open(page, "keys");
    await lines(page, three, "two");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("abc", { delay: 30 });
    await expect.poll(() => texts(page)).toEqual(["oneabctwo", "three"]);
  });

  test("Delete at the end of a line, letters, Backspace in them, Enter", async ({ page }) => {
    await open(page, "keys");
    await lines(page, three, "one", true);
    await page.keyboard.press("Delete");
    await page.keyboard.type("xyz", { delay: 30 });
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Enter");
    await page.keyboard.type("n");
    await expect.poll(() => texts(page)).toEqual(["onexy", "ntwo", "three"]);
  });

  test("a click elsewhere before they are here: the key counts where it was pressed", async ({
    page,
  }) => {
    await open(page, "keys");
    await lines(page, three, "two");
    await page.keyboard.press("Backspace");
    const box = await prose(page).locator("p", { hasText: "three" }).boundingBox();
    await page.mouse.click((box?.x ?? 0) + (box?.width ?? 0) - 4, (box?.y ?? 0) + 10);
    await page.keyboard.type("!");
    await expect.poll(() => texts(page)).toEqual(["onetwo", "three!"]);
  });

  test("a paste behind the key goes where the key left the caret", async ({ page }) => {
    await open(page, "keys");
    await lines(page, three, "two");
    await page.keyboard.press("Backspace");
    await prose(page).evaluate((el) => {
      const data = new DataTransfer();
      data.setData("text/plain", "PASTED");
      el.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
      );
    });
    await page.keyboard.type("!");
    await expect.poll(() => texts(page)).toEqual(["onePASTED!two", "three"]);
  });

  test("Tab in code, then a letter", async ({ page }) => {
    await open(page, "keys");
    const code = { type: "codeBlock", content: [{ type: "text", text: "go" }] };
    await lines(page, [code, p("one")], "go");
    await page.keyboard.press("Tab");
    await page.keyboard.type("z");
    await expect.poll(async () => (await texts(page))[0]).toMatch(/^\s+zgo$/);
  });

  test("Enter in code and out of a quote, with words behind it", async ({ page }) => {
    await open(page, "keys");
    const code = { type: "codeBlock", content: [{ type: "text", text: "  go {" }] };
    await lines(page, [code, p("a")], "  go {", true);
    await page.keyboard.press("Enter");
    await page.keyboard.type("z", { delay: 20 });
    await expect.poll(async () => (await texts(page))[0]).toMatch(/^ {2}go \{\n {3,}z$/);
  });

  test("a word taken away behind a key that waits, and the end of the line", async ({ page }) => {
    await open(page, "keys");
    await lines(page, [p("one"), p("two words")], "two words");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("ab cd", { delay: 20 });
    await page.keyboard.press(
      process.platform === "darwin" ? "Alt+Backspace" : "Control+Backspace",
    );
    await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.type("!");
    await expect.poll(() => texts(page)).toEqual(["oneab!two words"]);
  });

  test("a paste behind a key, and then an equation's own", async ({ page }) => {
    await open(page, "equation");
    await lines(page, three, "one", true);
    await newFormula(page);
    await paste(page, "text/plain", "x+y");
    await page.keyboard.press("Enter");
    await page.keyboard.type("!");
    await expect.poll(() => formulas(page)).toEqual(["x+y"]);
    await expect.poll(async () => (await texts(page))[0]).toBe("one!");
  });

  test("selected blocks: longer, shorter, deleted, and undone", async ({ page }) => {
    await open(page, "keys");
    await lines(page, three, "one");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Shift+ArrowDown");
    await page.keyboard.press("Shift+ArrowDown");
    await page.keyboard.press("Shift+ArrowUp");
    await page.keyboard.press("Backspace");
    await expect.poll(() => texts(page)).toContain("three");
    await expect.poll(() => texts(page)).not.toContain("two");
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(() => texts(page)).toEqual(["one", "two", "three"]);
  });

  test("the focus goes to a field outside: the text gets its keys, the field nothing", async ({
    page,
  }) => {
    await open(page, "keys");
    await lines(page, three, "two");
    await page.evaluate(() => {
      const field = document.createElement("input");
      field.id = "outside";
      field.value = "mine";
      document.body.prepend(field);
    });
    await page.keyboard.press("Backspace");
    await page.keyboard.type("abc", { delay: 20 });
    await page.keyboard.press("Backspace");
    await page.locator("#outside").focus();
    await page.keyboard.press("End");
    await page.keyboard.type("!");
    await expect.poll(() => texts(page)).toEqual(["oneabtwo", "three"]);
    await expect(page.locator("#outside")).toBeFocused();
    await expect(page.locator("#outside")).toHaveValue("mine!");
  });

  test("Shift with the arrows behind a waiting key selects after it, and a letter takes the place", async ({
    page,
  }) => {
    await open(page, "keys");
    await lines(page, three, "two");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.type("X");
    await expect.poll(() => texts(page)).toEqual(["oXtwo", "three"]);
  });

  test("Enter behind a waiting key goes to the menu that / has opened", async ({ page }) => {
    await open(page, "keys");
    await lines(page, [p("one"), p("two")], "two");
    await page.keyboard.press("Backspace");
    await page.keyboard.type(" /quote", { delay: 20 });
    await page.keyboard.press("Enter");
    await expect.poll(() => outline(page)).toEqual(["blockquote1:one two"]);
  });

  test("Backspace at the start of a card's text leaves the text", async ({ page }) => {
    await open(page, "keys", "/?island");
    const inside = prose(page).locator(".satrain-island [contenteditable=true]").first();
    await inside.click();
    const before = await inside.textContent();
    await inside.evaluate((el) => {
      const first = document.createTreeWalker(el, NodeFilter.SHOW_TEXT).nextNode();
      if (first) getSelection()?.collapse(first, 0);
    });
    await page.keyboard.press("Backspace");
    await page.waitForTimeout(LATE + 600);
    expect(await inside.textContent()).toBe(before);
  });

  test("select all works in the same moment", async ({ page }) => {
    await open(page, "keys");
    await lines(page, three, "two");
    await page.keyboard.press("ControlOrMeta+a");
    expect(await page.evaluate(() => getSelection()?.toString())).toBe("two");
    await page.keyboard.type("new");
    expect(await texts(page)).toEqual(["one", "new", "three"]);
  });
});

test("EC-CMT-10 a comment sent before its code is here is saved once, on its words", async ({
  page,
}) => {
  await open(page, "comments", "/collab.html?none&diagnostics", "ada");
  await page
    .locator(".satrain-prose[contenteditable=true]")
    .first()
    .getByText("Two days in Jeddah")
    .dblclick({ position: { x: 20, y: 20 } });
  await expect
    .poll(() => page.evaluate(() => window.__satrain?.["ada"]?.selection.get().text ?? ""))
    .toBe("Two");
  const threads = () =>
    page.evaluate(
      () =>
        window.__satrain?.["ada"]?.comments.threads
          .getSnapshot()
          .map(({ id, anchor }) => ({ id, quote: anchor?.quote })) ?? [],
    );
  // The page comes with conversations of its own.
  const there = (await threads()).map(({ id }) => id);
  const added = async () => (await threads()).filter(({ id }) => !there.includes(id));
  await page.keyboard.press("ControlOrMeta+Alt+m");
  await expect(page.locator(".satrain-composer [contenteditable=true]").first()).toBeFocused();
  await page.keyboard.type("Why this?");
  await page.keyboard.press("ControlOrMeta+Enter");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect.poll(async () => (await added()).length).toBe(1);
  await page.waitForTimeout(400);
  expect(await added()).toMatchObject([{ quote: "Two" }]);
  expect((await threads()).length).toBe(there.length + 1);
});

const formulas = (page: Page): Promise<unknown[]> =>
  page.evaluate(() => {
    const found: unknown[] = [];
    window.__satrain?.["doc"]?.tiptap.state.doc.descendants((node) => {
      if (node.type.name === "mathInline") found.push(node.attrs["latex"]);
    });
    return found;
  });
const newFormula = (page: Page) =>
  page.evaluate(() =>
    window.__satrain?.["doc"]?.tiptap.commands.insertContent({ type: "mathInline", attrs: {} }),
  );

test("EC-BHV-34 a new equation: what is typed before its field is here is the formula", async ({
  page,
}) => {
  await open(page, "equation");
  await lines(page, [p("one")], "one", true);
  await newFormula(page);
  await page.keyboard.type("x^3", { delay: 30 });
  await page.keyboard.press("Backspace");
  await page.keyboard.type("2");
  await page.keyboard.press("Enter");
  await page.keyboard.type(" is", { delay: 30 });
  await expect.poll(() => formulas(page)).toEqual(["x^2"]);
  await expect.poll(async () => (await texts(page))[0]).toBe("one is");
});

test("EC-BHV-34 a new equation left for another line before its field is here", async ({
  page,
}) => {
  await open(page, "equation");
  await lines(page, three, "one", true);
  await newFormula(page);
  await page.keyboard.type("a+b", { delay: 30 });
  await prose(page).locator("p", { hasText: "three" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type("!");
  await expect.poll(() => formulas(page)).toEqual(["a+b"]);
  await expect.poll(() => texts(page)).toEqual(["one", "two", "three!"]);
  await expect(prose(page).locator(".satrain-math__field")).toHaveCount(0);
});

const bullets = {
  type: "bulletList",
  content: ["x", "y"].map((t) => ({ type: "listItem", content: [p(t)] })),
};
const tasks = {
  type: "taskList",
  content: [{ type: "taskItem", attrs: { checked: false }, content: [p("todo")] }],
};
/** What the page is made of, as `kind:text` of its lines. */
const outline = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    window.__satrain?.["doc"]?.tiptap.state.doc.descendants((node, pos, parent) => {
      const { doc } = window.__satrain?.["doc"]?.tiptap.state ?? {};
      if (node.isTextblock)
        out.push(`${parent?.type.name}${doc?.resolve(pos).depth}:${node.textContent}`);
    });
    return out;
  });

test("EC-BHV-34 a line moved into a list, words, and a click elsewhere", async ({ page }) => {
  await open(page, "moves");
  await lines(page, [p("go"), bullets, p("end")], "go", true);
  await page.keyboard.press("ControlOrMeta+Shift+ArrowDown");
  await page.keyboard.type("ing", { delay: 20 });
  await prose(page).locator("p", { hasText: "end" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type("!");
  await expect
    .poll(() => outline(page))
    .toEqual(["listItem2:x", "doc0:going", "listItem2:y", "doc0:end!"]);
});

test("EC-BHV-34 Tab from one kind of list into another, Enter and words behind it", async ({
  page,
}) => {
  await open(page, "moves");
  await lines(page, [bullets, tasks], "todo", true);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.keyboard.type("next", { delay: 20 });
  await expect
    .poll(() => outline(page))
    .toEqual(["listItem2:x", "listItem2:y", "taskItem4:todo", "taskItem4:next"]);
});

/** Put this on the clipboard of a paste, as the browser does. */
const paste = (page: Page, type: string, data: string): Promise<void> =>
  prose(page).evaluate(
    (el, [kind, text]) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData(kind, text);
      el.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
      );
    },
    [type, data] as const,
  );

test("EC-PST-22 a paste over selected words, and words typed behind it", async ({ page }) => {
  await open(page, "paste");
  await lines(page, three, "two");
  await page.keyboard.press("ControlOrMeta+a");
  await paste(page, "text/html", "<b>PASTED</b>");
  await page.keyboard.type("abc", { delay: 20 });
  await expect.poll(() => texts(page)).toEqual(["one", "PASTEDabc", "three"]);
});

test("EC-PST-22 two pastes with words between them stay in order", async ({ page }) => {
  await open(page, "paste");
  await lines(page, three, "two");
  await paste(page, "text/plain", "1");
  await page.keyboard.type("a");
  await paste(page, "text/plain", "2");
  await page.keyboard.type("b");
  await expect.poll(() => texts(page)).toEqual(["one", "1a2btwo", "three"]);
});

test("EC-MED-01 a picture goes where it was pasted, and the caret stays where the person is", async ({
  page,
}) => {
  await open(page, "uploads", "/?media");
  await lines(page, three, "one", true);
  await prose(page).evaluate(async (el) => {
    const canvas = document.createElement("canvas");
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done));
    const clipboardData = new DataTransfer();
    if (blob) clipboardData.items.add(new File([blob], "a.png", { type: "image/png" }));
    el.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
    );
  });
  await page.waitForTimeout(300); // the paste itself has landed: only the queue is on its way
  await prose(page).locator("p", { hasText: "three" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type("!");
  await expect(prose(page).locator("figure")).toHaveCount(1);
  await page.keyboard.type("?");
  await expect.poll(() => outline(page)).toContain("doc0:three!?");
  const kinds = await page.evaluate(() =>
    window.__satrain?.["doc"]?.getJSON().content?.map(({ type }) => type),
  );
  expect(kinds?.slice(0, 3)).toEqual(["paragraph", "image", "paragraph"]);
});

test("EC-MED-18 a picture that does not load says so late, and Retry counts", async ({ page }) => {
  let there = false;
  await page.route("https://cdn.test/late.png*", (route) =>
    there
      ? route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/>',
        })
      : route.abort(),
  );
  await open(page, "media", "/?media");
  await lines(
    page,
    [p("one"), { type: "image", attrs: { src: "https://cdn.test/late.png", alt: "Late" } }],
    "one",
  );
  const again = prose(page).getByRole("button", { name: "Try again" });
  await expect(again).toBeVisible({ timeout: 15_000 });
  there = true;
  await again.click();
  await expect(prose(page).locator("figure")).toHaveAttribute("data-load-state", "ready");
});

test("EC-STO-16 words written before the journal's code is here are there after a crash", async ({
  page,
}) => {
  await open(page, "journal", "/?journal=1");
  await prose(page).locator("p").first().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" KEEP-ME");
  await page.waitForTimeout(LATE + 1500);
  await page.reload();
  const banner = page.locator(".satrain-banner[data-kind='recovery']");
  await expect(banner).toBeVisible({ timeout: LATE + 5000 });
  await banner.getByRole("button", { name: "Restore" }).click();
  await expect(prose(page)).toContainText("KEEP-ME");
});

test("a selection toolbar whose code comes while the button is still down waits until it is up", async ({
  page,
}) => {
  let send = (): void => undefined;
  const asked = new Promise<void>((wanted) => {
    void page.route(/ui\/bubble-toolbar\.tsx/, async (route) => {
      wanted();
      await new Promise<void>((go) => {
        send = go;
      });
      await route.continue();
    });
  });
  await page.goto("/?table");
  const cells = page.locator(".satrain-prose[contenteditable=true] table").first().locator("th");
  await expect(cells.nth(1)).toBeVisible();
  await expect(page.locator(".satrain-math[data-drawn]").first()).toBeVisible();
  const corner = (i: number) =>
    cells.nth(i).evaluate((el) => {
      const { left, top } = el.getBoundingClientRect();
      return { x: left + 8, y: top + 8 };
    });
  const [a, b] = [await corner(0), await corner(1)];
  await asked;
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(a.x + 70, a.y, { steps: 3 });
  const here = page.waitForResponse(/ui\/bubble-toolbar\.tsx/);
  send();
  await here;
  // Words are chosen and the code is here: the bar would stand over the next cell, and take the pointer from it.
  await page.waitForTimeout(500);
  await expect(page.locator(".satrain-bubble")).toHaveCount(0);
  await page.mouse.move(b.x, b.y, { steps: 2 });
  await page.mouse.up();
  await expect(cells.locator("xpath=self::*[contains(@class,'selectedCell')]")).toHaveCount(2);

  // On the word: beside it Chromium puts a caret and chooses nothing.
  await cells.first().dblclick({ position: { x: 24, y: 18 } });
  await expect(page.locator(".satrain-bubble[data-ready]:not([data-leaving])")).toBeVisible();
});
