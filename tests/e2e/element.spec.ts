import { expect, type Page, test } from "@playwright/test";
import type { SatrainEditorElement } from "@satrain/element";

const text = (page: Page, id = "first") =>
  page.locator(`#${id} .satrain-prose[contenteditable=true]`);
async function open(page: Page, query = ""): Promise<void> {
  await page.goto(`/element.html${query}`);
  await expect(text(page)).toBeVisible();
  await page.waitForFunction(() => window.__element?.events.includes("satrain-ready"));
}
const first = <T>(page: Page, fn: (el: SatrainEditorElement) => T) =>
  page.locator("#first").evaluate(fn as (el: Element) => T);
/** What the form would send now. */
const sent = (page: Page) =>
  page.evaluate(() => {
    const form = document.getElementById("form");
    return form instanceof HTMLFormElement ? [...new FormData(form).entries()] : [];
  });

test.describe("<satrain-editor>", () => {
  test("starts with the HTML inside it and has the whole interface", async ({ page }) => {
    await open(page);
    await expect(text(page).locator("h1")).toHaveText("Thank you");
    await text(page).locator("p").last().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/head");
    await page.getByRole("option", { name: "Heading 2" }).click();
    await page.keyboard.type("Second");
    await expect(text(page).locator("h2")).toHaveText("Second");
  });

  test("a database can be made with no option, is part of the document, and comes back with it", async ({
    page,
  }) => {
    await open(page);
    await text(page).locator("p").last().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/database");
    await page.getByRole("option", { name: "Database", exact: true }).click();
    const block = page.locator("#first .satrain-database");
    await expect(block.getByRole("grid")).toBeVisible();
    // Its name is waiting to be typed.
    await page.keyboard.type("Trips");
    await page.keyboard.press("Enter");
    await expect(block).toContainText("Trips");
    await expect.poll(() => first(page, (el) => el.value)).toContain("Trips");
    // The same document in an element that has not loaded databases yet.
    await page.evaluate(() => {
      const from = document.getElementById("first") as SatrainEditorElement; // as-ok: this page's own element
      const copy = document.createElement("satrain-editor") as SatrainEditorElement; // as-ok: this page's own element
      copy.id = "copy";
      copy.json = from.json;
      document.body.append(copy);
    });
    await expect(page.locator("#copy .satrain-database").getByRole("grid")).toBeVisible();
    await expect(page.locator("#copy .satrain-database")).toContainText("Trips");
  });

  test("an app's own store takes the place of the databases in the document", async ({ page }) => {
    await open(page, "?store");
    await text(page).locator("p").last().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/database");
    await page.getByRole("option", { name: "Database", exact: true }).click();
    const block = page.locator("#first .satrain-database");
    await expect(block.getByRole("grid")).toBeVisible();
    await page.keyboard.type("Trips");
    await page.keyboard.press("Enter");
    await expect(block).toContainText("Trips");
    // The page holds which database it is; its name and rows are the app's.
    await expect.poll(() => first(page, (el) => JSON.stringify(el.json))).toContain('"databaseId"');
    expect(await first(page, (el) => JSON.stringify(el.json))).not.toContain("Trips");
  });

  test("databases can be left out", async ({ page }) => {
    await open(page);
    await first(page, (el) => {
      el.options = { databases: false };
    });
    await text(page).locator("p").last().click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/");
    await expect(page.getByRole("option", { name: "Heading 2" })).toBeVisible();
    await page.keyboard.type("database");
    await expect(page.getByRole("option", { name: "Database", exact: true })).toHaveCount(0);
  });

  test("a form sends what is on the screen, even a moment after the last key", async ({ page }) => {
    await open(page);
    await text(page).locator("p").last().click();
    await page.keyboard.press("End");
    await page.keyboard.type(" And more");
    const [[name, value] = ["", ""], ...rest] = await sent(page);
    expect(rest).toHaveLength(0);
    expect(name).toBe("body");
    expect(String(value)).toContain("The book arrived on Monday. And more");
  });

  test("disabled, a disabled fieldset, and read only behave as they do for a textarea", async ({
    page,
  }) => {
    await open(page);
    await first(page, (el) => {
      el.readOnly = true;
    });
    await expect(page.locator("#first .satrain-prose")).toHaveAttribute("contenteditable", "false");
    expect(await sent(page)).toHaveLength(1);
    await first(page, (el) => {
      el.readOnly = false;
      el.disabled = true;
    });
    expect(await sent(page)).toHaveLength(0);
    await first(page, (el) => {
      el.disabled = false;
      const set = document.createElement("fieldset");
      set.disabled = true;
      el.before(set);
      set.append(el);
    });
    await expect(page.locator("#first .satrain-prose")).toHaveAttribute("contenteditable", "false");
    expect(await sent(page)).toHaveLength(0);
    await page.locator("fieldset").evaluate((el) => el.removeAttribute("disabled"));
    await expect(text(page)).toBeVisible();
  });

  test("required: an empty editor stops the form, typing lets it through", async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const form = document.getElementById("form");
      form?.addEventListener("submit", (e) => {
        e.preventDefault();
        window.__element?.events.push("submit");
      });
    });
    await first(page, (el) => {
      el.required = true;
      el.value = "";
    });
    await page.locator("#save").click();
    expect(
      await first(page, (el) => [el.validity?.valueMissing, el.validationMessage !== ""]),
    ).toEqual([true, true]);
    expect(await page.evaluate(() => window.__element?.events.includes("submit"))).toBe(false);
    await text(page).click();
    await page.keyboard.type("Now");
    await page.locator("#save").click();
    expect(await page.evaluate(() => window.__element?.events.includes("submit"))).toBe(true);
  });

  test("reset goes back to the text of the page; a click on the label puts the caret in", async ({
    page,
  }) => {
    await open(page);
    await page.locator("#label").click();
    await expect(text(page)).toBeFocused();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.press("Backspace");
    await page.locator("#reset").click();
    await expect(text(page).locator("h1")).toHaveText("Thank you");
  });

  test("input fires once for a burst of typing, change once when the focus leaves", async ({
    page,
  }) => {
    await open(page);
    await text(page).locator("p").last().click();
    await page.keyboard.type("quick words");
    await page.waitForTimeout(700);
    const events = () =>
      page.evaluate(() => window.__element?.events.filter((e) => e === "input" || e === "change"));
    expect(await events()).toEqual(["input"]);
    await page.locator("#save").focus();
    await expect.poll(events).toEqual(["input", "change"]);
    await text(page).locator("p").last().click();
    await page.locator("#save").focus();
    await page.waitForTimeout(100);
    expect(await events()).toEqual(["input", "change"]);
  });

  test("a two-way binding that hands the value back does not move the caret", async ({ page }) => {
    await open(page);
    await first(page, (el) => {
      el.addEventListener("input", () => {
        el.value = String(el.value);
      });
    });
    await text(page)
      .locator("p")
      .last()
      .click({ position: { x: 1, y: 8 } });
    await page.keyboard.type("ab", { delay: 20 });
    await page.waitForTimeout(700);
    await page.keyboard.type("cd");
    await expect(text(page).locator("p").last()).toHaveText("abcdThe book arrived on Monday.");
  });

  test("moved in the page it is the same editor; taken out and put back it has the same text", async ({
    page,
  }) => {
    await open(page);
    await text(page).locator("p").last().click();
    await page.keyboard.press("End");
    await page.keyboard.type("!");
    await first(page, (el) => {
      Reflect.set(window, "was", el.editor);
      document.getElementById("other")?.append(el);
    });
    expect(await first(page, (el) => Reflect.get(window, "was") === el.editor)).toBe(true);
    await text(page).locator("p").last().click();
    await page.keyboard.press("ControlOrMeta+z");
    await expect(text(page).locator("p").last()).toHaveText("The book arrived on Monday.");
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await page.evaluate(async () => {
      const el = document.getElementById("first");
      if (!el) return;
      el.remove();
      await new Promise((done) => setTimeout(done, 50));
      document.getElementById("form")?.prepend(el);
    });
    await expect(text(page).locator("p").last()).toHaveText("The book arrived on Monday.!");
    await text(page).locator("p").last().click();
    await page.keyboard.press("End");
    await page.keyboard.type("?");
    await expect(text(page).locator("p").last()).toHaveText("The book arrived on Monday.!?");
    // Nothing of the first life is left beside the page.
    expect(await page.locator("[data-satrain-portal]").count()).toBeLessThanOrEqual(1);
    expect(await sent(page)).toHaveLength(1);
  });

  test("properties set before the script arrived are not lost", async ({ page }) => {
    await open(page);
    await page.evaluate(async () => {
      const el = document.createElement("late-editor");
      el.id = "late";
      Reflect.set(el, "options", { placeholder: "Later" });
      Reflect.set(el, "value", "<p>Set early</p>");
      Reflect.set(el, "format", "html");
      document.body.append(el);
      const kind = customElements.get("satrain-editor");
      if (kind) customElements.define("late-editor", class extends kind {});
    });
    await expect(text(page, "late")).toHaveText("Set early");
  });

  test("it works inside somebody else's shadow root, styles and menus included", async ({
    page,
  }) => {
    await open(page);
    await page.evaluate(() => {
      const host = document.createElement("div");
      host.id = "host";
      document.body.prepend(host);
      const root = host.attachShadow({ mode: "open" });
      const inside = document.createElement("p");
      inside.textContent = "Inside";
      const editor = document.createElement("satrain-editor");
      editor.append(inside);
      root.append(editor);
    });
    const inside = page.locator("#host .satrain-prose[contenteditable=true]");
    await inside.locator("p").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/quote");
    const option = page.getByRole("option", { name: "Quote" });
    await expect(option).toBeVisible();
    expect(await option.evaluate((el) => getComputedStyle(el).display)).toBe("flex");
    await page.keyboard.press("Enter");
    await expect(inside.locator("blockquote")).toBeVisible();
  });

  test("a page with loud styles of its own does not reach the editor", async ({ page }) => {
    const keys = ["color", "fontFamily", "fontSize", "borderWidth", "textTransform", "padding"];
    const look = async () => {
      await page.waitForLoadState("networkidle"); // the parts of the toolbar that load on their own
      return page.locator("#first").evaluate(
        (el, props) =>
          [...el.querySelectorAll("h1, p, button, svg, .satrain-toolbar")].map((node) => {
            const style = getComputedStyle(node);
            return [node.tagName, ...props.map((name) => Reflect.get(style, name))].join("|");
          }),
        [...keys, "margin", "textIndent", "letterSpacing", "backgroundColor"],
      );
    };
    await open(page);
    const plain = await look();
    for (const host of ["flat", "meyer", "loud"]) {
      await open(page, `?host=${host}`);
      expect(await look(), host).toEqual(plain);
    }
  });

  test("one line of the page's CSS changes a variable", async ({ page }) => {
    await open(page);
    await page.addStyleTag({ content: ".satrain-root { --satrain-accent: rgb(1, 2, 3) }" });
    expect(
      await page
        .locator("#first .satrain-root")
        .evaluate((el) => getComputedStyle(el).getPropertyValue("--satrain-accent")),
    ).toBe("rgb(1, 2, 3)");
  });

  test("a value that cannot be read says so and leaves the text alone", async ({ page }) => {
    await open(page);
    const said: string[] = [];
    page.on("console", (m) => m.type() === "error" && said.push(m.text()));
    await first(page, (el) => {
      el.format = "json";
      el.value = "<p>This is HTML</p>";
    });
    await expect(text(page).locator("h1")).toHaveText("Thank you");
    expect(said.join()).toContain('format="html"');
    expect(await page.evaluate(() => window.__element?.events)).toContain("satrain-error");
  });

  test("follows the language and direction around it", async ({ page }) => {
    await open(page);
    await page.evaluate(() => {
      const box = document.createElement("section");
      box.lang = "ar";
      const editor = document.createElement("satrain-editor");
      editor.id = "ar";
      box.append(editor);
      document.body.prepend(box);
    });
    await expect(page.locator("#ar .satrain-root")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("#ar").getByRole("textbox")).toHaveAccessibleName(/[\u0600-\u06ff]/);
  });
});
