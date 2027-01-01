import { expect, type Page, test } from "@playwright/test";
import { caretAtEnd, pick, scrolled, settled } from "./helpers.ts";

/** Another language while the page is open (`window.__speak`, the prop of the host). */
const speak = (page: Page, locale: string): Promise<void> =>
  page.evaluate((to) => window.__speak?.(to), locale);

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

async function open(page: Page, query: string, content: readonly unknown[]): Promise<void> {
  await page.goto(`/bare.html?${query}`);
  await expect(page.locator(".satrain-prose")).toBeVisible();
  await page.evaluate((nodes) => {
    window.__satrain?.["bare"]?.setContent({ type: "doc", content: nodes } as never);
  }, content);
}

const caret = (page: Page) =>
  page.evaluate(() => {
    const e = window.__satrain?.["bare"];
    return [e?.tiptap.state.selection.from, e?.isFocused, Math.round(scrollY)];
  });

test("EC-LOC-05 the language changes in place: caret, scroll, undo and an open menu stay", async ({
  page,
}) => {
  await open(
    page,
    "",
    Array.from({ length: 60 }, (_, i) => para(`Line ${i}`)),
  );
  await page.locator(".satrain-prose p", { hasText: "Line 50" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" more");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  const menu = page.getByRole("listbox");
  await expect(menu.getByRole("option", { name: /^Heading 1/ })).toBeVisible();
  await settled(page);
  await scrolled(page);
  const before = await caret(page);
  const same = await page.locator(".satrain-prose p").first().elementHandle();

  await speak(page, "ar");
  await expect(menu.getByRole("option", { name: /^عنوان 1/ })).toBeVisible();
  expect(await caret(page)).toEqual(before);
  await expect(page.locator(".satrain-prose")).toHaveAttribute("lang", "ar");
  await expect(page.locator(".satrain-prose")).toHaveAttribute("dir", "rtl");
  // The very same blocks: nothing was built again.
  expect(await same?.evaluate((el) => el.isConnected)).toBe(true);

  await page.keyboard.press("Escape");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("بعد");
  await expect(page.locator(".satrain-prose p", { hasText: "بعد" })).toBeVisible();
  for (let i = 0; i < 6; i++) await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator(".satrain-prose p", { hasText: /^Line 50$/ })).toBeVisible();
});

test("EC-LOC-05 no frame speaks two languages, and what the document draws follows", async ({
  page,
}) => {
  await open(page, "hint", [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "On " },
        { type: "date", attrs: { value: "2026-12-25" } },
      ],
    },
    {
      type: "toggle",
      content: [{ type: "toggleSummary" }, { type: "toggleContent", content: [para("in")] }],
    },
    {
      type: "taskList",
      content: [{ type: "taskItem", attrs: { checked: false }, content: [para("Buy")] }],
    },
    { type: "audio", attrs: { src: "/sample.wav" } },
  ]);
  const prose = page.locator(".satrain-prose");
  await expect(prose.locator(".satrain-player__toggle")).toHaveAttribute("aria-label", "Play");
  const mixed = await prose.evaluate(
    (root) =>
      new Promise<string[]>((done) => {
        const seen: string[] = [];
        const look = (): void => {
          const all = [
            root.getAttribute("lang") === "ar",
            /[\u0600-\u06ff]/.test(root.querySelector(".satrain-date")?.textContent ?? ""),
            /[\u0600-\u06ff]/.test(
              root.querySelector(".satrain-toggle__chevron")?.getAttribute("aria-label") ?? "",
            ),
          ];
          seen.push(all.map(Number).join(""));
          if (seen.length < 20) requestAnimationFrame(look);
          else done([...new Set(seen)]);
        };
        requestAnimationFrame(look);
        window.__speak?.("ar");
      }),
  );
  expect(mixed.filter((m) => m !== "000" && m !== "111")).toEqual([]);
  expect(mixed).toContain("111");
  await expect(prose.locator(".satrain-toggle__summary")).toHaveAttribute(
    "data-placeholder",
    "عنوان القسم",
  );
  await expect(prose.getByRole("checkbox", { name: "مهمة: Buy" })).toBeAttached();
  await expect(prose.locator(".satrain-player__toggle")).toHaveAttribute("aria-label", "تشغيل");
  await expect(prose.locator(".satrain-player__seek")).not.toHaveAttribute("aria-label", /[a-z]/i);

  await speak(page, "en");
  await expect(prose.locator(".satrain-date")).toHaveText(/Dec/);
});

test("EC-LOC-05 the hint of the host and the name of the page follow; a database too", async ({
  page,
}) => {
  await open(page, "hint&db", [{ type: "paragraph" }]);
  const line = page.locator(".satrain-prose p").first();
  await expect(line).toHaveAttribute("data-placeholder", "Write your idea");
  await speak(page, "ar");
  await expect(line).toHaveAttribute("data-placeholder", "اكتب فكرتك");
  await line.click();
  await page.keyboard.type("/");
  await page
    .getByRole("option", { name: /^جدول بيانات|^قاعدة بيانات/ })
    .first()
    .click();
  const db = page.locator(".satrain-database");
  await expect(db.getByRole("grid")).toBeVisible();
  await settled(page);
  const arabic = await db.innerText();
  await speak(page, "en");
  await expect(db.getByRole("grid")).toBeVisible();
  await expect.poll(() => db.innerText()).not.toBe(arabic);
  await expect(db.getByText("New", { exact: true }).first()).toBeVisible();
});

test("EC-LOC-05 an open palette, block menu and link field are in the new language at once", async ({
  page,
}) => {
  await open(page, "", [para("Some words"), para("More")]);
  const line = page.locator(".satrain-prose p").first();
  await line.click();
  await page.keyboard.press("ControlOrMeta+Alt+k");
  await expect(page.getByRole("option", { name: /^Bold/ })).toBeVisible();
  await speak(page, "ar");
  await expect(page.getByRole("option", { name: /^غامق/ })).toBeVisible();
  await expect(page.getByRole("option", { name: /^Bold/ })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.locator(".satrain-prose")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+/");
  await expect(page.getByRole("menu").getByText(/^تكرار/)).toBeVisible();
  await speak(page, "en");
  await expect(page.getByRole("menu").getByText(/^Duplicate/)).toBeVisible();
  // A language that reads the same way.
  await speak(page, "en-XA");
  await expect(page.getByRole("menu").getByText(/Duplicate/)).toHaveCount(0);
});

test("EC-LOC-05 a file size, the tooltip of a due date, a page without a name and typed quotes follow", async ({
  page,
}) => {
  await open(page, "notes", [
    { type: "file", attrs: { src: "/a.pdf", name: "a.pdf", size: 1_500_000 } },
    {
      type: "taskList",
      content: [
        {
          type: "taskItem",
          attrs: { checked: false },
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "@25 Dec",
                  marks: [{ type: "due", attrs: { date: "2026-12-25" } }],
                },
              ],
            },
          ],
        },
      ],
    },
    { type: "paragraph", content: [{ type: "noteLink", attrs: { noteId: "n1", title: "" } }] },
    { type: "paragraph" },
  ]);
  const prose = page.locator(".satrain-prose");
  const size = prose.locator(".satrain-file__size");
  const due = prose.locator("[datetime='2026-12-25']");
  const note = prose.locator(".satrain-note-link");
  const said = async () => [
    await size.innerText(),
    await due.getAttribute("title"),
    await note.innerText(),
  ];
  const english = await said();
  const last = prose.locator("> p").last();
  await last.click();
  await page.keyboard.type('"a"');
  await expect(last).toHaveText("“a”");

  await speak(page, "ar");
  await expect(size).toHaveText(/[\u0600-\u06ff]/);
  await expect(due).toHaveAttribute("title", /ديسمبر/);
  await expect(note).toHaveText(/[\u0600-\u06ff]/);
  await page.keyboard.type(' "b"');
  await expect(last).toHaveText('“a” "b"');

  await speak(page, "en");
  await expect.poll(said).toEqual(english);
  await page.keyboard.type(' "c"');
  await expect(last).toHaveText('“a” "b" “c”');
});

test("EC-LOC-05 asked for without a network, the language comes with it", async ({
  page,
  context,
}) => {
  await open(page, "", [para("Some words")]);
  await context.setOffline(true);
  await speak(page, "ar");
  await page.waitForTimeout(300);
  await expect(page.locator(".satrain-prose")).toHaveAttribute("lang", "en");
  await context.setOffline(false);
  await expect(page.locator(".satrain-prose")).toHaveAttribute("lang", "ar");
});

/** What must not change with the language. */
const here = (page: Page) =>
  page.evaluate(() => {
    const e = window.__satrain?.["doc"] ?? window.__satrain?.["db"] ?? window.__satrain?.["ai"];
    const text = e?.getText();
    return [e?.id, text, e?.tiptap.state.selection.from, e?.isFocused, Math.round(scrollY)];
  });

for (const [path, change] of [
  ["/", (page: Page) => pick(page, "Language", "ar")],
  ["/database.html?diagnostics", (page: Page) => pick(page, "Language", "ar")],
  ["/ai.html?diagnostics", (page: Page) => pick(page, "Language", "ar")],
] as const)
  test(`EC-LOC-05 choosing a language in the page ${path} keeps the words, the caret, the scroll and the undo`, async ({
    page,
  }) => {
    await page.goto(path);
    const prose = page.locator(".pg-doc [contenteditable=true]").first();
    await caretAtEnd(prose.locator("> p").first());
    await page.keyboard.type(" and half a sent");
    await page.locator(".pg-controls").scrollIntoViewIfNeeded();
    const before = await here(page);
    await change(page);
    const all = page.locator("[contenteditable=true].satrain-prose");
    await expect(prose).toHaveAttribute("lang", "ar");
    for (const one of await all.all()) await expect(one).toHaveAttribute("lang", "ar");
    // The list has the focus now; the caret waits where it was.
    const after = await here(page);
    expect(after.filter((_, i) => i !== 3)).toEqual(before.filter((_, i) => i !== 3));
    await page.evaluate(() => {
      const w = window.__satrain;
      (w?.["doc"] ?? w?.["db"] ?? w?.["ai"])?.focus();
    });
    await page.keyboard.type("ence");
    await expect(prose.locator("> p").first()).toContainText("and half a sentence");
    await page.keyboard.press("ControlOrMeta+z");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(prose.locator("> p").first()).not.toContainText("half");
    // Loaded again, the page opens in the language that was chosen.
    await page.reload();
    await expect(prose).toHaveAttribute("lang", "ar");
  });

for (const path of [
  "/collab.html",
  "/rooms.html?nostore",
  "/look.html",
  "/mobile.html",
  "/chat.html",
])
  test(`the address chooses the language and the theme of ${path}`, async ({ page }) => {
    await page.goto(`${path}${path.includes("?") ? "&" : "?"}locale=ar&theme=dark`);
    const prose = page.locator("[contenteditable=true].satrain-prose").first();
    await expect(prose).toHaveAttribute("lang", "ar");
    await expect(prose).toHaveAttribute("dir", "rtl");
    await expect(page.locator("[data-satrain-theme=dark]").first()).toBeAttached();
  });
