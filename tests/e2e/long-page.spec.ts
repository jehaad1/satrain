import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { docSurface } from "./helpers.ts";
import { test } from "./test.ts";

/**
 * A page as somebody writes it, with real keys from an empty line on: titles, lists, tasks, quotes, code, a table, pastes
 * from other apps, and all of it moved, turned and thrown away again. Then everything is undone, and everything redone.
 */
const fixture = (name: string): string => readFileSync(`fixtures/clipboard/${name}.html`, "utf8");

const WORDS = {
  en: {
    title: "Trip to the coast",
    lead: "We leave on Friday after lunch. ",
    bold: "Bring water",
    items: ["tent", "food", "bread", "dates", "lamp"],
    tasks: ["call the camp", "fill the tank", "check the tires"],
    quote: "The road is long",
    after: "See you there",
    cells: ["who", "what", "Sara", "food"],
  },
  ar: {
    title: "رحلة الى البحر",
    lead: "نخرج يوم الجمعة بعد الغداء. ",
    bold: "خذوا الماء",
    items: ["خيمة", "طعام", "خبز", "تمر", "مصباح"],
    tasks: ["اتصل بالمخيم", "املأ الخزان", "افحص الاطارات"],
    quote: "الطريق طويل",
    after: "نلتقي هناك",
    cells: ["من", "ماذا", "سارة", "طعام"],
  },
} as const;

const json = (page: Page): Promise<string> =>
  page.evaluate(() => JSON.stringify(window.__satrain?.["doc"]?.tiptap.state.doc.toJSON()));
/** The types of the blocks of the page, from the top. */
const kinds = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    window.__satrain?.["doc"]?.tiptap.state.doc.forEach((n) => void out.push(n.type.name));
    return out;
  });

async function paste(page: Page, html: string): Promise<void> {
  const before = await json(page);
  await page.evaluate((html) => {
    const data = new DataTransfer();
    data.setData("text/html", html);
    document
      .querySelector<HTMLElement>(".pg-doc [contenteditable=true]")
      ?.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
      );
  }, html);
  await expect.poll(() => json(page)).not.toBe(before); // the code for it may come late
}

for (const lang of ["en", "ar"] as const)
  test(`EC-UND-27 a long page written with keys, undone to the empty line and redone, is the same page (${lang})`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const w = WORDS[lang];
    const key = async (...keys: string[]): Promise<void> => {
      for (const k of keys) await page.keyboard.press(k.replace("Mod", "ControlOrMeta"));
    };
    const write = (text: string): Promise<void> => page.keyboard.type(text);

    await page.goto(lang === "ar" ? "/?rtl" : "/");
    await expect(docSurface(page)).toBeVisible();
    await page.evaluate(() => {
      const editor = window.__satrain?.["doc"];
      editor?.setContent({ type: "doc", content: [{ type: "paragraph" }] });
      editor?.focus();
    });
    await page.waitForTimeout(300);
    const empty = await json(page);

    // A title, a line with a bold word and a line break, one joined to the line before.
    await write(`# ${w.title}`);
    await key("Enter");
    await write(w.lead);
    await key("Mod+b");
    await write(w.bold);
    await key("Mod+b", "Shift+Enter");
    await write("2 l");
    await key("Enter");
    await write("x");
    await key("Home", "Backspace", "End", "Backspace", "Enter");
    // A list with sub-items, and out of it again.
    await write(`- ${w.items[0]}`);
    await key("Enter");
    await write(w.items[1]);
    await key("Enter", "Tab");
    await write(w.items[2]);
    await key("Enter");
    await write(w.items[3]);
    await key("Enter", "Shift+Tab");
    await write(w.items[4]);
    await key("Enter", "Enter");
    // Tasks: one ticked, one moved up, one made twice and thrown away.
    await write(`[] ${w.tasks[0]}`);
    await key("Mod+Enter", "Enter");
    await write(w.tasks[1]);
    await key("Enter");
    await write(w.tasks[2]);
    await key("Mod+Shift+ArrowUp", "Mod+d", "Backspace"); // the copy is what is selected
    expect(await kinds(page)).toEqual(["heading", "paragraph", "bulletList", "taskList"]);
    // On the last line of the page: a quote, code, and what other apps have in the clipboard.
    const last = async (): Promise<void> => {
      await page.evaluate(() => window.__satrain?.["doc"]?.focus("end"));
      await key("Enter", "Enter");
      await expect.poll(async () => (await kinds(page)).at(-1)).toBe("paragraph");
    };
    await last();
    await write(`> ${w.quote}`);
    await last();
    await write("``` ");
    await write("let a = 1;");
    await key("Enter");
    await write("a++;");
    await key("Mod+Enter");
    for (const app of ["word", "google-docs", "notion"]) {
      await paste(page, fixture(app));
      await key("Enter");
      await write(w.after);
      await key("Enter");
    }
    // A table from the menu, written from cell to cell.
    await write("/");
    await expect(page.getByRole("listbox").first()).toBeVisible();
    await write("table");
    await expect(page.getByRole("option").first()).toBeVisible();
    await key("Enter");
    await expect(docSurface(page).locator("table").last()).toBeVisible();
    for (const cell of w.cells) {
      await write(cell);
      await key("Tab");
    }
    // Lines are selected, turned into something else, moved, and thrown away.
    await page.evaluate((text) => {
      const editor = window.__satrain?.["doc"];
      let at = 0;
      editor?.tiptap.state.doc.descendants((n, pos) => {
        if (n.isText && n.text === text) at = pos + 1;
      });
      editor?.selection.set(at);
    }, w.after);
    await key("Mod+Alt+2", "Mod+Shift+ArrowUp", "Mod+Shift+ArrowUp", "Mod+Shift+ArrowDown");
    await key("Shift+ArrowUp", "Shift+ArrowUp", "Mod+Shift+8", "Tab", "Mod+Shift+9");
    await key("Escape", "Shift+ArrowUp", "Mod+Shift+ArrowDown", "Mod+d", "Backspace");
    await page.waitForTimeout(700); // the last step is closed

    const written = await json(page);
    const walk = async (by: string, can: "undo" | "redo"): Promise<string[]> => {
      const seen = [await json(page)];
      for (let i = 0; i < 400; i++) {
        const more = await page.evaluate(
          (can) => window.__satrain?.["doc"]?.tiptap.can()[can]() ?? false,
          can,
        );
        if (!more) return seen;
        await key(by);
        seen.push(await json(page));
      }
      throw new Error(`${can} never ends`);
    };
    const back = await walk("Mod+z", "undo");
    expect(back.length).toBeGreaterThan(30);
    expect(back.at(-1)).toBe(empty);
    // Every press took something back.
    expect(back.filter((page, i) => page === back[i - 1])).toEqual([]);
    const forth = await walk("Mod+Shift+z", "redo");
    expect(forth.at(-1)).toBe(written);
    expect(forth).toEqual(back.toReversed());
    // What is on the screen is what is in the document.
    expect(
      await page.evaluate(() => {
        const view = window.__satrain?.["doc"]?.tiptap.view;
        const wrong: string[] = [];
        view?.state.doc.descendants((n, pos) => {
          if (!n.isTextblock || n.type.name === "codeBlock") return;
          const el = view.nodeDOM(pos);
          const shown = (el?.textContent ?? "").replaceAll(/[\u200b\ufeff]/g, "");
          const text = n.textBetween(0, n.content.size, "", "");
          if (!shown.includes(text)) wrong.push(`${text} is shown as ${shown}`);
        });
        return wrong;
      }),
    ).toEqual([]);
    expect(errors).toEqual([]);
  });
