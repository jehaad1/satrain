import AxeBuilder from "@axe-core/playwright";
import { type BrowserContext, expect, type Page, test } from "@playwright/test";
import type { SatrainEditor } from "@satrain/core";
import { settled } from "./helpers.ts";

const surface = (page: Page) =>
  page.locator(".pg-main .satrain-prose[contenteditable=true]").first();

/** Two tabs of one browser are two people in one room, without a server. */
async function room(context: BrowserContext, name: string): Promise<[Page, Page]> {
  const open = async (user: string, color: string): Promise<Page> => {
    const page = await context.newPage();
    const who = `user=${user}&id=${user.toLowerCase()}&color=${encodeURIComponent(color)}`;
    await page.goto(`/rooms.html?room=${name}&${who}`);
    await expect(surface(page).getByRole("heading", { name: "Launch plan" })).toBeVisible();
    return page;
  };
  const sara = await open("Sara", "#0174e0");
  return [sara, await open("Omar", "#d1328e")];
}

const threads = (page: Page) => page.locator(".satrain-threads");
const words = (page: Page) => surface(page).locator(".satrain-comment");

async function comment(page: Page, word: string, text: string): Promise<void> {
  await page.evaluate((wanted) => {
    const { __editor: editor } = window as unknown as { __editor: SatrainEditor };
    editor.focus();
    editor.tiptap.state.doc.descendants((node, pos) => {
      const at = node.isText ? (node.text ?? "").indexOf(wanted) : -1;
      if (at >= 0) editor.selection.set(pos + at, pos + at + wanted.length);
    });
  }, word);
  await page.keyboard.press("ControlOrMeta+Alt+m");
  await expect(page.locator(".satrain-composer [contenteditable=true]").first()).toBeFocused();
  await page.keyboard.type(text);
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(words(page).filter({ hasText: word })).toHaveCount(1);
}

test("EC-SYN-53 the first words of a person who joins stand where the caret is", async ({
  context,
}) => {
  const [sara, omar] = await room(context, "join");
  await omar.evaluate(() =>
    (window as unknown as { __editor: SatrainEditor }).__editor.focus("start"),
  );
  await omar.keyboard.type("Our ");
  await expect(surface(sara).locator("h1")).toHaveText("Our Launch plan");
});

test("EC-CMT-14 comments in a room are shared, answered, resolved and there after a reload", async ({
  context,
}) => {
  const [sara, omar] = await room(context, "comments");
  await comment(sara, "review", "Which review is this?");

  await words(omar).first().click();
  await expect(threads(omar)).toContainText("Sara");
  await expect(threads(omar)).toContainText("Which review is this?");
  // Only the author can change it.
  await expect(threads(omar).getByRole("button", { name: "Edit" })).toHaveCount(0);
  await threads(omar).getByRole("button", { name: "Reply" }).click();
  await omar.keyboard.type("The one on Thursday.");
  await omar.keyboard.press("ControlOrMeta+Enter");
  await expect(threads(omar)).toContainText("The one on Thursday.");

  await sara.reload();
  await words(sara).first().click();
  await expect(threads(sara)).toContainText("Omar");
  await expect(threads(sara)).toContainText("The one on Thursday.");
  await threads(sara).getByRole("button", { name: "Resolve" }).click();
  await expect(words(omar).first()).toHaveAttribute("data-resolved", "");
});

test("EC-CMT-16 a thread opens beside its words and leaves the caret in the text", async ({
  context,
}) => {
  const [sara] = await room(context, "beside");
  await comment(sara, "review", "Which review is this?");
  await words(sara).first().click();
  await expect(threads(sara)).toBeVisible();
  await expect(surface(sara)).toBeFocused();
  await settled(sara);
  const { violations } = await new AxeBuilder({ page: sara })
    .include(".satrain-threads")
    .disableRules(["region"])
    .analyze();
  expect(violations).toEqual([]);

  // Writing on closes it, and the words go where the caret was.
  await sara.keyboard.type("X");
  await expect(threads(sara)).toHaveCount(0);
  await expect(words(sara).first()).toContainText("X");

  // What was not sent is there again.
  await words(sara).first().click();
  await threads(sara).getByRole("button", { name: "Reply" }).click();
  await sara.keyboard.type("A long thought");
  await sara.keyboard.press("Escape");
  await sara.keyboard.press("Escape");
  await expect(threads(sara)).toHaveCount(0);
  await expect(surface(sara)).toBeFocused();
  await words(sara).first().click();
  await expect(threads(sara)).toContainText("A long thought");
});

test("EC-CMT-32 the first press opens the thread, whatever was selected; marking words opens nothing", async ({
  context,
}) => {
  const [sara] = await room(context, "press");
  await comment(sara, "Thursday", "Really?");
  // With the block of the words selected.
  await sara.evaluate(() => {
    const { __editor: editor } = window as unknown as { __editor: SatrainEditor };
    const block = editor.blocks.list()[1];
    if (block) editor.blocks.select(block.id);
  });
  await words(sara).first().click();
  await expect(threads(sara)).toContainText("Really?");
  await sara.keyboard.press("Escape");
  await expect(threads(sara)).toHaveCount(0);
  // The end of a drag over them marks words.
  const box = await words(sara).first().boundingBox();
  if (!box) throw new Error("no commented words");
  const y = box.y + box.height / 2;
  await sara.mouse.move(box.x - 30, y);
  await sara.mouse.down();
  await sara.mouse.move(box.x + box.width - 6, y, { steps: 5 });
  await sara.mouse.up();
  await sara.waitForTimeout(300);
  await expect(threads(sara)).toHaveCount(0);
  await words(sara)
    .first()
    .click({ modifiers: ["Shift"] });
  await sara.waitForTimeout(300);
  await expect(threads(sara)).toHaveCount(0);
});

test.describe("on a phone", () => {
  test("EC-CMT-33 the sheet of a thread takes the place of the keyboard, and gives it back", async ({
    browser,
  }) => {
    const size = { width: 390, height: 844 };
    // Firefox tells of the screen of this computer unless it is asked for here.
    const context = await browser.newContext({ hasTouch: true, viewport: size, screen: size });
    const [sara] = await room(context, "sheet");
    await comment(sara, "Thursday", "Really?");
    await surface(sara).getByRole("paragraph").filter({ hasText: "Send it to the team" }).tap();
    await expect(surface(sara)).toBeFocused();
    await words(sara).first().tap();
    await expect(threads(sara)).toContainText("Really?");
    // Nothing to type into has the focus: a phone puts its keyboard away.
    await expect(surface(sara)).not.toBeFocused();
    // Not the picture of the sheet before it, on its way out.
    const shade = sara.locator(".satrain-dock-layer:not([data-leaving]) > .satrain-dock-shade");
    await shade.tap({ position: { x: 40, y: 200 } });
    await expect(threads(sara)).toHaveCount(0);
    await expect(surface(sara)).toBeFocused();
    await sara.keyboard.type("X");
    // At the finger, or at the edge of the word as an iPhone does it.
    await expect(surface(sara).getByText(/Thu.*X/)).toHaveCount(1);
    await context.close();
  });
});

test("EC-CMT-17 the line for an answer becomes an editor in the same place and size", async ({
  context,
}) => {
  const [sara] = await room(context, "line");
  await comment(sara, "review", "Which review is this?");
  await words(sara).first().click();
  const line = threads(sara).getByRole("button", { name: "Reply" });
  await expect(line).toBeVisible();
  await settled(sara);
  const before = await line.boundingBox();
  await line.click();
  const field = threads(sara).locator(".satrain-composer__input").last();
  await expect(field.locator("[contenteditable=true]")).toBeFocused();
  await settled(sara);
  const after = await field.boundingBox();
  if (!before || !after) throw new Error("no line for an answer");
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  expect(Math.abs(after.height - before.height)).toBeLessThan(1);
});

test("EC-CMT-18 a button counts the open threads and opens the list of all of them", async ({
  context,
}) => {
  const [sara, omar] = await room(context, "list");
  const button = omar.getByRole("button", { name: /^Comments/ });
  await expect(button).toHaveCount(0);
  await comment(sara, "review", "Which review is this?");
  await comment(sara, "numbers", "He sends them on Monday.");
  await expect(button).toHaveText(/2$/);
  await button.click();
  const list = omar.locator(".satrain-comments-pop");
  await list.getByRole("button", { name: "numbers" }).click();
  await expect(words(omar).last()).toHaveAttribute("data-active", "");
  await settled(omar);
  const { violations } = await new AxeBuilder({ page: omar })
    .include(".satrain-comments-pop")
    .disableRules(["region"])
    .analyze();
  expect(violations).toEqual([]);
  await list.getByRole("button", { name: "Resolve" }).last().click();
  await expect(button).toHaveText(/1$/);
  await list.getByRole("tab", { name: /Resolved/ }).click();
  await expect(list).toContainText("He sends them on Monday.");
  await omar.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  await expect(button).toBeFocused();
});

test("EC-CMT-19 a table is commented from its menu and carries a sign for everybody", async ({
  context,
}) => {
  const [sara, omar] = await room(context, "blocks");
  await sara.evaluate(() => {
    const { __editor: editor } = window as unknown as { __editor: SatrainEditor };
    const cell = (text: string) => ({
      type: "tableCell",
      content: [{ type: "paragraph", content: [{ type: "text", text }] }],
    });
    const second = editor.blocks.list({ depth: 0 })[1];
    if (!second) throw new Error("no second block");
    editor.blocks.insert(
      [{ type: "table", content: [{ type: "tableRow", content: [cell("One"), cell("Two")] }] }],
      { after: second.id },
    );
  });
  const table = surface(sara).locator("table");
  await table.hover();
  await sara.locator(".satrain-grip").first().click();
  await sara.locator(".satrain-menu").getByText("Comment", { exact: true }).click();
  await expect(sara.locator(".satrain-composer [contenteditable=true]")).toBeFocused();
  await sara.keyboard.type("Is this all?");
  await sara.keyboard.press("ControlOrMeta+Enter");

  const sign = omar.locator(".satrain-block-thread__sign");
  await expect(sign).toHaveCount(1);
  await settled(omar);
  const [at, box] = [await sign.boundingBox(), await surface(omar).locator("table").boundingBox()];
  if (!at || !box) throw new Error("no sign");
  expect(Math.abs(at.y - box.y)).toBeLessThan(10);
  await sign.click();
  await expect(threads(omar)).toContainText("Is this all?");
  // Without the table there is no sign, and with it again there is.
  await sara.evaluate(() => {
    const { __editor: editor } = window as unknown as { __editor: SatrainEditor };
    const found = editor.blocks.list().find((b) => b.type === "table");
    if (found) editor.blocks.remove(found.id);
  });
  await expect(sign).toHaveCount(0);
  await sara.evaluate(() =>
    (window as unknown as { __editor: SatrainEditor }).__editor.commands.undo(),
  );
  await expect(sign).toHaveCount(1);
});

test("EC-CMT-38 on a phone the words of a block end before the sign of its comments", async ({
  context,
}) => {
  const [sara] = await room(context, "narrow");
  await sara.setViewportSize({ width: 390, height: 800 });
  const sign = sara.locator(".satrain-block-thread__sign");
  const ends = [
    "The harbor is quiet in the morning, and the first boats leave before the sun is up.",
    "الميناء هادئ في الصباح، وتخرج أول القوارب قبل شروق الشمس بقليل كل يوم من أيام السنة.",
  ];
  for (const text of ends) {
    const id = await sara.evaluate(async (words) => {
      const { __editor: editor } = window as unknown as { __editor: SatrainEditor };
      const first = editor.blocks.list({ depth: 0 })[0];
      if (!first) throw new Error("no block");
      const line = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });
      editor.blocks.insert([line(words)], { after: first.id });
      const made = editor.blocks.list({ depth: 0 })[1];
      if (!made) throw new Error("no new block");
      await editor.comments.create({ type: "doc", content: [line("Why?")] }, { blockId: made.id });
      return made.id;
    }, text);
    await expect(sign).toHaveCount(1);
    await settled(sara);
    const covered = await sign.evaluate((el, block) => {
      const page = el.closest(".pg-main");
      const words = page?.querySelector(`.satrain-prose [data-id="${block}"]`);
      if (!words) throw new Error("no block");
      const at = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(words);
      return [...range.getClientRects()].some(
        (r) => r.left < at.right && r.right > at.left && r.top < at.bottom && r.bottom > at.top,
      );
    }, id);
    expect(covered).toBe(false);
    // Without the comment the lines have all of the page again.
    await sara.evaluate(async (block) => {
      const { __editor: editor } = window as unknown as { __editor: SatrainEditor };
      const thread = editor.comments.threads
        .getSnapshot()
        .find((t) => t.anchor.kind === "block" && t.anchor.blockId === block);
      if (thread) await editor.comments.remove(thread.id);
    }, id);
    await expect(sign).toHaveCount(0);
    await expect(sara.locator("[data-flag-commented]")).toHaveCount(0);
  }
});

test("EC-SYN-49 my undo leaves what somebody else wrote in my table, with their caret in it", async ({
  context,
}) => {
  const [sara, omar] = await room(context, "undo");
  await sara.evaluate(() => {
    const { __editor: editor } = window as unknown as { __editor: SatrainEditor };
    editor.focus();
    editor.tiptap.state.doc.descendants((node, pos) => {
      if (node.text?.startsWith("Everyone")) editor.selection.set(pos + node.text.length);
    });
  });
  await sara.keyboard.press("Enter");
  await sara.keyboard.type("/table");
  await sara.getByRole("option", { name: "Table", exact: true }).click();
  const cell = (page: Page) => surface(page).locator("td").first();
  await cell(omar).click();
  await omar.keyboard.type("Omar was here");
  await expect(cell(sara)).toHaveText("Omar was here");

  const inCell = async (): Promise<void> => {
    await expect(cell(sara)).toHaveText("Omar was here");
    await expect(surface(sara).locator("tr")).toHaveCount(3);
    await expect(async () => {
      const caret = await sara.locator(".satrain-presence-caret").first().boundingBox();
      const box = await cell(sara).boundingBox();
      if (!caret || !box) throw new Error("no caret");
      expect(caret.y).toBeGreaterThanOrEqual(box.y - 1);
      expect(caret.y).toBeLessThan(box.y + box.height);
    }).toPass({ timeout: 4000 });
  };
  await sara.keyboard.press("ControlOrMeta+z");
  await inCell();
  await sara.keyboard.press("ControlOrMeta+Shift+z");
  await inCell();
  // He goes on in the same place.
  await omar.keyboard.type("!");
  await expect(cell(sara)).toHaveText("Omar was here!");
  await expect(cell(omar)).toHaveText("Omar was here!");
});

const caretBehind = (page: Page, wanted: string): Promise<void> =>
  page.evaluate((text) => {
    const { __editor: editor } = window as unknown as { __editor: SatrainEditor };
    editor.focus();
    editor.tiptap.state.doc.descendants((node, pos) => {
      const at = node.isText ? (node.text ?? "").indexOf(text) : -1;
      if (at >= 0) editor.selection.set(pos + at + text.length);
    });
  }, wanted);
const line = (page: Page, text: string) => surface(page).locator("p").filter({ hasText: text });

test("EC-SYN-49 he writes on behind his own words after my undo and my redo", async ({
  context,
}) => {
  const [sara, omar] = await room(context, "along");
  await caretBehind(sara, "Thursday.");
  await sara.keyboard.press("Enter");
  await sara.keyboard.type("Mine");
  await line(omar, "Mine").click();
  await omar.keyboard.press("End");
  await omar.keyboard.type(" OMAR");
  await expect(line(sara, "Mine OMAR")).toBeVisible();
  await expect(async () => {
    await sara.keyboard.press("ControlOrMeta+z");
    await expect(line(omar, "Mine")).toHaveCount(0, { timeout: 300 });
  }).toPass();
  await sara.keyboard.press("ControlOrMeta+z");
  await expect(line(omar, "Thursday. OMAR")).toBeVisible();
  await omar.keyboard.type(" more");
  await expect(line(sara, "Thursday. OMAR more")).toBeVisible();
  await sara.keyboard.press("ControlOrMeta+Shift+z");
  await sara.keyboard.press("ControlOrMeta+Shift+z");
  await expect(line(omar, "Mine OMAR more")).toBeVisible();
  await omar.keyboard.type("!");
  await expect(line(sara, "Mine OMAR more!")).toBeVisible();
});

test("EC-SYN-56 a word is composed on while somebody else changes the line", async ({
  context,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "only Chromium can be told to compose");
  const [sara, omar] = await room(context, "compose");
  await caretBehind(omar, "review");
  const keyboard = await context.newCDPSession(omar);
  const compose = (text: string) =>
    keyboard.send("Input.imeSetComposition", {
      text,
      selectionStart: text.length,
      selectionEnd: text.length,
    });
  await compose("か");
  await compose("かん");
  await expect(line(sara, "reviewかん is")).toBeVisible();
  await caretBehind(sara, "Everyone");
  await sara.keyboard.type(" else");
  await expect(line(omar, "Everyone else writes")).toBeVisible();
  await compose("かんじ");
  await keyboard.send("Input.insertText", { text: "漢字" });
  await omar.keyboard.type("!");
  for (const page of [sara, omar])
    await expect(
      line(page, "Everyone else writes here at the same time. The review漢字! is"),
    ).toBeVisible();
});

const quickThread = (page: Page, start: string, length: number, say: string): Promise<void> =>
  page.evaluate(
    async ([from, size, text]) => {
      const { __editor: editor } = window as unknown as { __editor: SatrainEditor };
      let at = -1;
      editor.tiptap.state.doc.descendants((node, pos) => {
        const i = node.isTextblock ? node.textContent.indexOf(from) : -1;
        if (i >= 0 && at < 0) at = pos + 1 + i;
      });
      await editor.comments.create(
        { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] },
        { range: { from: at, to: at + size } },
      );
    },
    [start, length, say] as const,
  );

test("EC-CMT-20 a comment names somebody who is here", async ({ context }) => {
  const [sara, omar] = await room(context, "names");
  await caretBehind(sara, "Small steps");
  await sara.keyboard.press("ControlOrMeta+Alt+m");
  const composer = sara.locator(".satrain-composer [contenteditable=true]").first();
  await expect(composer).toBeFocused();
  await sara.keyboard.type("Ask @om");
  await sara.getByRole("option", { name: "Omar" }).click();
  await expect(composer).toBeFocused();
  await sara.keyboard.type("please");
  await sara.keyboard.press("ControlOrMeta+Enter");
  await expect(words(omar)).toHaveCount(1);
  await words(omar).click();
  await expect(threads(omar)).toContainText("Ask @Omar please");
});

test("EC-CMT-20 in a comment people stand before the days, and Enter takes the first of them", async ({
  context,
}) => {
  const [sara] = await room(context, "first");
  await caretBehind(sara, "Small steps");
  await sara.keyboard.press("ControlOrMeta+Alt+m");
  const composer = sara.locator(".satrain-composer [contenteditable=true]").first();
  await expect(composer).toBeFocused();
  // As fast as the keys go.
  await sara.keyboard.type("@");
  await sara.keyboard.press("Enter");
  await sara.keyboard.type("please");
  await expect(composer).toHaveText("@Omar please");
  await sara.keyboard.type(" @");
  await expect(sara.getByRole("option")).toHaveText([/Omar/, /Today/, /Tomorrow/]);
  await sara.keyboard.press("Escape");
});

test("EC-CMT-21 a press opens all threads of the place, also when a block was selected", async ({
  context,
}) => {
  const [sara] = await room(context, "layers");
  await quickThread(sara, "Everyone", 60, "Whole");
  await quickThread(sara, "here at the same", 21, "Part");
  await quickThread(sara, "same time", 4, "Word");
  await surface(sara).getByRole("heading").first().click();
  await sara.keyboard.press("Escape");
  await words(sara)
    .filter({ hasText: /^same$/ })
    .last()
    .click();
  await expect(threads(sara).locator(".satrain-thread")).toHaveText([/Word/, /Part/, /Whole/]);
});

test("EC-CMT-22 the list follows the page and keeps its tabs in sight", async ({ context }) => {
  const [sara] = await room(context, "many");
  await quickThread(sara, "Small steps", 5, "Last in the page");
  for (let i = 0; i < 24; i++) await quickThread(sara, "Everyone writes here", 3 + i, `No. ${i}`);
  await sara.getByRole("button", { name: /^Comments/ }).click();
  const list = sara.locator(".satrain-comments-pop");
  await expect(list.locator(".satrain-thread")).toHaveCount(25);
  const last = list.locator(".satrain-thread").last();
  await expect(last).toContainText("Last in the page");
  await last.scrollIntoViewIfNeeded();
  await expect(list.getByRole("tab", { name: /Open/ })).toBeInViewport({ ratio: 1 });
});

test("EC-CMT-34 a resolved thread leaves softly: what is under it moves up, the keys go on to the next", async ({
  context,
}) => {
  const [sara] = await room(context, "resolve");
  await comment(sara, "review", "Which review is this?");
  await comment(sara, "numbers", "He sends them on Monday.");
  await sara.getByRole("button", { name: /^Comments/ }).click();
  const list = sara.locator(".satrain-comments-pop");
  await settled(sara);
  const cards = list.locator(".satrain-thread[data-thread]");
  await expect(cards).toHaveCount(2);
  /** The places of the last thread, frame by frame, from now on. */
  const watch = (): Promise<void> =>
    sara.evaluate(() => {
      const log: number[] = [];
      Object.assign(window, { __tops: log });
      const step = (): void => {
        const all = document.querySelectorAll(".satrain-comments-pop .satrain-thread[data-thread]");
        const top = [...all].at(-1)?.getBoundingClientRect().top;
        if (top !== undefined) log.push(top);
        if (log.length < 60) requestAnimationFrame(step);
      };
      step();
    });
  await watch();
  // A double click is one press: the thread that comes to this place is not resolved with it.
  const at = await cards.first().getByRole("button", { name: "Resolve" }).boundingBox();
  if (!at) throw new Error("no button");
  await sara.mouse.click(at.x + 8, at.y + 8);
  await sara.waitForTimeout(260);
  await sara.mouse.down({ clickCount: 2 });
  await sara.mouse.up({ clickCount: 2 });
  await expect(list.locator(".satrain-thread")).toHaveCount(1);
  await expect(cards).toHaveCount(1);
  await expect(list.getByRole("tab", { name: "Resolved" })).toHaveText(/1$/);
  const tops = await sara.evaluate(() => (window as unknown as { __tops: number[] }).__tops);
  const first = tops[0] ?? 0;
  const last = tops.at(-1) ?? 0;
  expect(first - last).toBeGreaterThan(40);
  // On its way, not only here and there, and never back.
  expect(tops.filter((top) => top < first - 2 && top > last + 2).length).toBeGreaterThan(1);
  expect(tops.every((top, i) => i === 0 || top <= (tops[i - 1] ?? top) + 0.5)).toBe(true);

  // With the keys: the last one goes, and the focus is on the tab and not lost.
  await cards.first().getByRole("button", { name: "Resolve" }).focus();
  await sara.keyboard.press("Enter");
  await expect(list.locator(".satrain-thread")).toHaveCount(0);
  await expect(list.getByRole("tab", { name: "Open" })).toBeFocused();
  // Another tab is another list: nothing of the one before stays under it.
  await sara.keyboard.press("ArrowRight");
  expect(await list.locator("[data-leaving]").count()).toBe(0);
  await expect(cards).toHaveCount(2);
});

test("EC-SYN-57 a full storage without a server says that nothing is saved, until it is", async ({
  context,
}) => {
  const [sara] = await room(context, "full");
  const status = sara.locator(".satrain-sync");
  await expect(status).toContainText("Saved");
  await sara.evaluate(() => {
    const { put } = IDBObjectStore.prototype;
    const page = window as unknown as { __full: boolean };
    page.__full = true;
    IDBObjectStore.prototype.put = function (...args) {
      if (page.__full) throw new DOMException("full", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  await caretBehind(sara, "Small steps");
  await sara.keyboard.type(" and more");
  await expect(status).toContainText("Not saved");
  await sara.evaluate(() => {
    (window as unknown as { __full: boolean }).__full = false;
  });
  await expect(status).toHaveText("Saved", { timeout: 9000 });
  await sara.reload();
  await expect(line(sara, "Small steps and more")).toBeVisible();
});
