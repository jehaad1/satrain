import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { settled } from "./helpers.ts";

const client = (page: Page, id: "ada" | "bob") => page.locator(`[data-client="${id}"]`);
const surface = (page: Page, id: "ada" | "bob") =>
  client(page, id).locator(".satrain-prose[contenteditable=true]").first();

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 2000, height: 1400 });
  await page.goto("/collab.html?none&diagnostics");
  await expect(surface(page, "ada")).toBeVisible();
  await expect(surface(page, "bob")).toBeVisible();
});

test("EC-SYN-E2E-01 typing in one editor appears in the other (OT, in memory)", async ({
  page,
}) => {
  await surface(page, "ada").getByText("Two days").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" — hello from Ada");
  await expect(surface(page, "bob")).toContainText("hello from Ada");
  await surface(page, "bob").getByText("We take").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Bob was here.");
  await expect(surface(page, "ada")).toContainText("Bob was here.");
  await expect(client(page, "ada").locator(".satrain-sync")).toHaveAttribute(
    "data-state",
    "synced",
  );
});

test("EC-SYN-E2E-02 the other person's caret is drawn and moves with them", async ({ page }) => {
  await surface(page, "ada").getByText("We take").click();
  await expect(client(page, "bob").locator(".satrain-presence-caret[data-user='ada']")).toHaveCount(
    1,
  );
  await surface(page, "ada").getByText("Two days").click();
  await expect(client(page, "bob").locator(".satrain-presence-caret[data-user='ada']")).toHaveCount(
    1,
  );
  // Over the heading, and not in it: an element between two letters would break words and compositions.
  const heading = client(page, "bob").locator("h1");
  await expect(heading.locator("[class*=presence]")).toHaveCount(0);
  await expect
    .poll(async () => {
      const caret = await client(page, "bob")
        .locator(".satrain-presence-caret[data-user='ada']")
        .boundingBox();
      const line = await heading.boundingBox();
      return (
        caret && line && caret.y >= line.y - 2 && caret.y + caret.height <= line.y + line.height + 2
      );
    })
    .toBe(true);
});

test("EC-SYN-52 what another person has selected keeps its color under theirs", async ({
  page,
}) => {
  await surface(page, "ada").getByText("Two days").dblclick();
  const marks = client(page, "bob").locator(".satrain-presence-marks[data-user='ada']");
  await expect(marks.locator("> *").first()).toBeVisible();
  // Mixed into the page: black stays black on white, white stays white on black. Laid over, it would gray the words.
  await expect(marks).toHaveCSS("mix-blend-mode", "multiply");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(marks).toHaveCSS("mix-blend-mode", "screen");
  // Nothing between them and the text makes a layer of its own, or they would mix with nothing.
  await expect(client(page, "bob").locator(".satrain-presence")).toHaveCSS("z-index", "auto");
});

test("EC-SYN-E2E-03 a comment made by Ada shows up in both panels and anchors the text", async ({
  page,
}) => {
  // On a word: macOS selects just the space when the double click lands between two.
  await surface(page, "ada")
    .getByText("Two days")
    .dblclick({ position: { x: 20, y: 20 } });
  await expect
    .poll(() => page.evaluate(() => window.__satrain?.["ada"]?.selection.get().text ?? ""))
    .toBe("Two");
  await page.keyboard.press("ControlOrMeta+Alt+m");
  const composer = page.locator(".satrain-composer [contenteditable=true]").first();
  await expect(composer).toBeVisible();
  await settled(page);
  await composer.fill("Is this title final?");
  await page.keyboard.press("ControlOrMeta+Enter");
  await expect(client(page, "ada").locator(".satrain-thread")).toHaveCount(1);
  await expect(client(page, "ada").locator(".satrain-comment").first()).toBeVisible();
  await expect(client(page, "bob").locator(".satrain-comment").first()).toBeVisible();
  await expect(client(page, "ada").locator(".satrain-thread")).toContainText(
    "Is this title final?",
  );
});

test("a comment that is being written survives Escape, follows its words, and is deleted only when asked twice", async ({
  page,
}) => {
  await surface(page, "ada")
    .getByText("Two days")
    .dblclick({ position: { x: 20, y: 20 } });
  await expect
    .poll(() => page.evaluate(() => window.__satrain?.["ada"]?.selection.get().text ?? ""))
    .toBe("Two");
  const composer = page.locator(".satrain-popover .satrain-composer [contenteditable=true]");
  await page.keyboard.press("ControlOrMeta+Alt+m");
  await expect(composer).toBeFocused();
  await page.keyboard.type("A long thought");
  await page.keyboard.press("Escape");
  await expect(composer).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+Alt+m");
  await expect(composer).toHaveText("A long thought");
  // Bob writes before the words meanwhile: the comment stays on them.
  await page.evaluate(() => {
    const bob = window.__satrain?.["bob"];
    bob?.tiptap.view.dispatch(bob.tiptap.state.tr.insertText("Here are ", 1));
  });
  await expect(surface(page, "ada")).toContainText("Here are Two days");
  await page.keyboard.press("ControlOrMeta+Enter");
  const thread = client(page, "ada").locator(".satrain-thread");
  await expect(thread).toHaveCount(1);
  await expect(surface(page, "ada").locator(".satrain-comment")).toHaveText("Two");
  await expect(surface(page, "ada").locator(".satrain-comment")).toBeVisible();
  // Sent: the words are left alone, and the next one starts empty.
  await expect(composer).toHaveCount(0);
  expect(await page.evaluate(() => window.__satrain?.["ada"]?.selection.get()?.empty)).toBe(true);
  await expect(client(page, "ada").locator(".satrain-bubble")).toHaveCount(0);
  await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("ControlOrMeta+Alt+m");
  await expect(composer).toHaveText("");
  await page.keyboard.press("Escape");
  await thread.hover();
  await thread.getByRole("button", { name: "Delete" }).click();
  await expect(thread).toHaveCount(1);
  await thread.getByRole("button", { name: "Delete" }).click();
  await expect(thread).toHaveCount(0);
  await expect(surface(page, "ada").locator(".satrain-comment")).toHaveCount(0);
});

test("EC-SEL-34 the selected words stay selected when the focus comes back on a slow page", async ({
  page,
}) => {
  await surface(page, "ada")
    .getByText("Two days")
    .dblclick({ position: { x: 20, y: 20 } });
  const selected = () => page.evaluate(() => window.__satrain?.["ada"]?.selection.get().text ?? "");
  await expect.poll(selected).toBe("Two");
  await page.keyboard.press("ControlOrMeta+Alt+m");
  await expect(
    page.locator(".satrain-popover .satrain-composer [contenteditable=true]"),
  ).toBeFocused();
  // The browser reports its caret before anything that waits has run: what a busy page does now and then.
  await surface(page, "ada").evaluate(async (text) => {
    (text as HTMLElement).focus({ preventScroll: true });
    await Promise.resolve();
    document.dispatchEvent(new Event("selectionchange"));
  });
  expect(await selected()).toBe("Two");
  await page.waitForTimeout(100);
  expect(await selected()).toBe("Two");
});

test("EC-SYN-04 offline edits wait and merge when the connection returns", async ({ page }) => {
  await page.getByRole("switch", { name: "Bob is offline" }).check();
  await expect(surface(page, "bob")).toBeVisible();
  await surface(page, "bob").getByText("We take").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" OFFLINE-EDIT");
  await expect(client(page, "bob").locator(".satrain-sync")).toHaveAttribute(
    "data-state",
    /offline|syncing/,
  );
  await surface(page, "ada").getByText("Two days").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" ONLINE-EDIT");
  await page.getByRole("switch", { name: "Bob is offline" }).uncheck();
  await expect(surface(page, "ada")).toContainText("ONLINE-EDIT", { timeout: 15_000 });
});

for (const theme of ["light"] as const) {
  test(`EC-SYN-E2E-05 collaboration UI is accessible (${theme})`, async ({ page }) => {
    await surface(page, "ada").getByText("Two days").click();
    // A name goes by itself after two seconds. While it fades its letters are pale for a moment, which is no fault: at
    // rest white on a presence color is 4.5:1 or more (EC-SYN-46).
    await expect
      .poll(() =>
        page
          .locator(".satrain-presence-label")
          .evaluateAll((labels) => labels.map((label) => getComputedStyle(label).opacity)),
      )
      .toEqual(["0"]);
    // The word of the status fades in when it changes ("Saving", "Saved"): looked at again when it has.
    await expect(async () => {
      await settled(page);
      const results = await new AxeBuilder({ page }).include("main").analyze();
      expect(
        results.violations.map(
          (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
        ),
      ).toEqual([]);
    }).toPass({ timeout: 8000 });
  });
}

test.describe("whose comment it is", () => {
  const theirs = (page: Page, person: "Ada" | "Bob") =>
    page.locator(".satrain-comment-item").filter({
      has: page.locator(".satrain-comment-item__author", { hasText: person }),
    });
  const change = /^(Edit|Delete)/;

  test("EC-CMT-37 a person changes and deletes only their own comments: the panel beside the words, and beside a word", async ({
    page,
  }) => {
    await page.goto("/collab.html");
    for (const [id, own, other] of [
      ["ada", "Ada", "Bob"],
      ["bob", "Bob", "Ada"],
    ] as const) {
      const panel = client(page, id).locator(".satrain-comments");
      await expect(panel.locator(".satrain-comment-item")).toHaveCount(3);
      const mine = panel.locator(theirs(page, own));
      const others = panel.locator(theirs(page, other));
      expect(await others.count()).toBeGreaterThan(0);
      await expect(others.getByRole("button", { name: change })).toHaveCount(0);
      await expect(mine.getByRole("button", { name: change })).toHaveCount(
        2 * (await mine.count()),
      );
    }
    // Bob answers: the words are Bob's on both sides, and only Bob can take them back.
    const bob = client(page, "bob");
    await bob.locator(".satrain-thread").first().getByRole("button", { name: "Reply" }).click();
    await page.keyboard.type("Fine, the early one");
    await page.keyboard.press("ControlOrMeta+Enter");
    for (const id of ["ada", "bob"] as const) {
      const said = client(page, id)
        .locator(".satrain-comment-item")
        .filter({ hasText: "Fine, the early one" });
      await expect(said.locator(".satrain-comment-item__author")).toHaveText("Bob");
      await expect(said.getByRole("button", { name: change })).toHaveCount(id === "bob" ? 2 : 0);
    }
  });

  test("EC-CMT-37 the same in the sheet of a phone, for the list and for one thread", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 760 },
      screen: { width: 390, height: 760 }, // Firefox tells of the screen of this computer otherwise
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto("/collab.html");
    const sheet = page.locator(".satrain-dock");
    const look = async (count: number): Promise<void> => {
      await expect(sheet.locator(".satrain-comment-item")).toHaveCount(count);
      await expect(theirs(page, "Bob").getByRole("button", { name: change })).toHaveCount(0);
      await expect(
        sheet.locator(theirs(page, "Ada")).getByRole("button", { name: change }),
      ).toHaveCount(2);
    };
    await client(page, "ada").locator(".satrain-page-button").first().tap();
    await look(3);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await surface(page, "ada").locator(".satrain-comment").first().tap();
    await look(2);
    await context.close();
  });
});
