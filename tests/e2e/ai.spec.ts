import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { caretAtEnd, pick, settled } from "./helpers.ts";

const surface = (page: Page) =>
  page.locator(".pg-doc .satrain-prose[contenteditable=true]").first();
const panel = (page: Page) => page.locator(".satrain-ai-result");

async function selectSentence(page: Page, words = "This sentence wants", x = 40): Promise<void> {
  await surface(page)
    .getByText(words)
    .dblclick({ position: { x, y: 12 } });
  // ProseMirror observes the native double-click selection asynchronously.
  await expect
    .poll(() => page.evaluate(() => window.__satrain?.["ai"]?.selection.range().empty))
    .toBe(false);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto("/ai.html?diagnostics");
  await expect(surface(page)).toBeVisible();
});

test("EC-AIX-E2E-01 ghost text appears after a pause, Tab accepts it as one undo step", async ({
  page,
}) => {
  await caretAtEnd(surface(page).getByText("What I like about"));
  await page.keyboard.type(" now");
  await expect(page.locator(".satrain-ghost")).toHaveText(/ask for a whole evening/, {
    timeout: 5000,
  });
  await page.keyboard.press("Tab");
  await expect(surface(page)).toContainText("ask for a whole evening");
  await expect(page.locator(".satrain-ghost")).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(surface(page)).not.toContainText("ask for a whole evening");
});

test("EC-AIX-E2E-02 Ctrl+J on a selection: Rewrite streams a preview with a diff; Replace commits; undo restores", async ({
  page,
}) => {
  await selectSentence(page);
  await page.keyboard.press("ControlOrMeta+j");
  const list = page.getByRole("listbox", { name: /AI actions/ });
  await expect(list).toBeVisible();
  await settled(page);
  await list.getByRole("option", { name: "Rewrite" }).click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator(".satrain-ai-result__body")).toContainText(/warm evenings/, {
    timeout: 5000,
  });
  expect(await surface(page).innerText()).toContain("This sentence wants"); // untouched while previewing
  await settled(page);
  await panel(page).getByRole("button", { name: "Replace", exact: true }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(surface(page)).toContainText("Short books, warm evenings.");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(surface(page)).toContainText("This sentence wants");
});

test("EC-AIX-E2E-03 'Continue writing' inserts blocks below only when chosen; Discard leaves the document alone", async ({
  page,
}) => {
  await surface(page).getByText("A letter to a new reader").click();
  await page.keyboard.press("ControlOrMeta+j");
  await page.getByRole("option", { name: "Continue writing" }).click();
  await expect(panel(page).getByText("in the morning, before the phone")).toBeVisible({
    timeout: 5000,
  });
  await settled(page);
  await panel(page).getByRole("button", { name: "Discard" }).click();
  await expect(panel(page)).toHaveCount(0);
  await expect(surface(page)).toBeFocused();
  await expect(surface(page)).not.toContainText("One page a day");
  await page.keyboard.press("ControlOrMeta+j");
  await page.getByRole("option", { name: "Continue writing" }).click();
  await expect(panel(page).getByRole("button", { name: "Insert below" })).toBeVisible({
    timeout: 5000,
  });
  await settled(page);
  await panel(page).getByRole("button", { name: "Insert below" }).click();
  await expect(surface(page)).toContainText("One page a day is enough");
  await expect(surface(page).locator("li")).toHaveCount(2);
});

test("EC-AIX-E2E-04 agent: goal → proposed change highlighted → Accept applies it as one undo step", async ({
  page,
}) => {
  await surface(page).getByText("A letter to a new reader").click();
  await page.keyboard.press("ControlOrMeta+Shift+j");
  const agent = page.locator(".satrain-agent");
  await expect(agent).toBeVisible();
  await settled(page);
  await agent.getByLabel("Goal for the agent").fill("Add a summary at the end");
  await agent.getByRole("button", { name: "Start" }).click();
  await expect(agent.locator(".satrain-agent__card")).toHaveCount(1, { timeout: 8000 });
  await expect(surface(page).locator("[data-flag-ai-pending]").first()).toBeVisible();
  expect(await surface(page).innerText()).not.toContain("Small books, read twice.");
  await agent.getByRole("button", { name: "Accept", exact: true }).click();
  await expect(surface(page)).toContainText("Small books, read twice.");
  await expect(surface(page).locator("[data-flag-ai-pending]")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await surface(page).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(surface(page)).not.toContainText("Small books, read twice.");
});

test("EC-AI-20 the buttons of a proposed change stay where they are while the agent goes on", async ({
  page,
}) => {
  await surface(page).getByText("A letter to a new reader").click();
  await page.keyboard.press("ControlOrMeta+Shift+j");
  const agent = page.locator(".satrain-agent");
  await settled(page);
  await agent.getByLabel("Goal for the agent").fill("Add a summary at the end");
  // Every frame from the first sight of the button until the agent says that it is done.
  const tops = page.locator("body").evaluate(
    (body) =>
      new Promise<readonly number[]>((done) => {
        const seen: number[] = [];
        const look = (): void => {
          const button = body.querySelector(".satrain-agent__card .satrain-btn[data-variant]");
          if (button) seen.push(Math.round(button.getBoundingClientRect().top));
          const outcome = body.querySelector(".satrain-agent__outcome")?.textContent ?? "";
          if (button && outcome !== "" && seen.length > 20) done(seen);
          else requestAnimationFrame(look);
        };
        look();
      }),
  );
  await agent.getByRole("button", { name: "Start" }).click();
  expect(new Set(await tops).size).toBe(1);
  await expect(agent.locator(".satrain-agent__outcome")).toHaveText("The agent is done.");
});

test("EC-AIX-E2E-05 the AI suggestions switch turns ghost text off", async ({ page }) => {
  await page.locator(".satrain-toolbar .satrain-ai-button").click();
  const row = page.getByRole("listbox", { name: /AI actions/ }).getByText("AI suggestions");
  await row.click();
  await expect(row).toHaveCount(0);
  await caretAtEnd(surface(page).getByText("What I like about"));
  await page.keyboard.type(" now");
  await page.waitForTimeout(700);
  await expect(page.locator(".satrain-ghost")).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  test(`EC-AIX-E2E-06 AI menu, preview and agent are accessible (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await selectSentence(page);
    await page.keyboard.press("ControlOrMeta+j");
    await expect(page.getByRole("listbox", { name: /AI actions/ })).toBeVisible();
    await settled(page);
    let results = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
      ),
    ).toEqual([]);
    await page.getByRole("option", { name: "Rewrite" }).click();
    await expect(panel(page)).toHaveAttribute("data-status", "done", { timeout: 5000 });
    await settled(page);
    results = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
      ),
    ).toEqual([]);
    await panel(page).getByRole("button", { name: "Discard" }).click();
    await surface(page).click();
    await page.keyboard.press("ControlOrMeta+Shift+j");
    await expect(page.locator(".satrain-agent")).toBeVisible();
    await settled(page);
    results = await new AxeBuilder({ page }).disableRules(["region"]).analyze();
    expect(
      results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
      ),
    ).toEqual([]);
  });
}

test("EC-AIX-E2E-07 Arabic UI: labels are translated and the menu works", async ({ page }) => {
  await pick(page, "Language", "ar");
  await expect(surface(page)).toBeVisible();
  await selectSentence(page, "هذه الجملة تريد", 690);
  await page.keyboard.press("ControlOrMeta+j");
  await expect(page.getByRole("listbox", { name: "إجراءات الذكاء الاصطناعي" })).toBeVisible();
  await settled(page);
  await page.getByRole("option", { name: "ترجمة" }).click();
  const values = page.getByRole("listbox", { name: "اللغة" });
  await expect(values.getByRole("option", { name: "العربية" })).toBeVisible();
  // Empty, the field reads as the page does: its placeholder begins at the right.
  await expect(page.locator(".satrain-ai textarea")).toHaveCSS("direction", "rtl");
});

test("EC-AI-19 the selection toolbar and the / menu lead to the same field, and the words stay marked", async ({
  page,
}) => {
  await selectSentence(page);
  await page.locator('.satrain-bubble [data-tool="ai"]').click();
  const field = page.locator(".satrain-ai textarea");
  await expect(field).toBeFocused();
  expect(await page.evaluate(() => CSS.highlights.has("satrain-held"))).toBe(true);
  await field.fill("in one line please");
  await page.keyboard.press("Enter");
  await expect(panel(page)).toHaveAttribute("data-status", "done");
  // A wish about the answer: a letter typed on a button goes to the field.
  await expect(panel(page).locator("[data-answer]")).toBeFocused();
  await page.keyboard.type("warmer");
  await expect(field).toHaveValue("warmer");
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue("");
  await expect(panel(page)).toHaveAttribute("data-status", "done");
  await page.keyboard.press("Escape");
  await expect(page.locator(".satrain-ai")).toHaveCount(0);
  expect(await page.evaluate(() => CSS.highlights.has("satrain-held"))).toBe(false);

  await caretAtEnd(surface(page).getByText("What I like about"));
  await page.keyboard.press("Enter");
  await page.keyboard.type("/ask");
  await page.getByRole("option", { name: "Ask AI" }).click();
  await expect(field).toBeFocused();
  await expect(field).toHaveAttribute("placeholder", /write anything/);
});

test("EC-AI-10 the panel stays under the words while the answer grows, and never jumps", async ({
  page,
}) => {
  await surface(page).getByText("A letter to a new reader").click();
  await page.keyboard.press("ControlOrMeta+j");
  // Looked at in every frame, from inside the page: a look from outside takes as long as a whole answer in some browsers.
  await page.locator("body").evaluate((body) => {
    const seen: [top: number, height: number][] = [];
    Object.assign(window, { __seen: seen });
    const look = (): void => {
      const box = body.querySelector(".satrain-popover");
      if (box?.querySelector('[data-status="streaming"]')) {
        const r = box.getBoundingClientRect();
        seen.push([Math.round(r.top), r.height]);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await page.getByRole("option", { name: "Continue writing" }).click();
  await expect(panel(page)).toHaveAttribute("data-status", "streaming");
  await expect(panel(page)).not.toHaveAttribute("data-status", "streaming");
  const seen = await page.evaluate(
    () => (window as unknown as { __seen: [number, number][] }).__seen,
  );
  expect(seen.length).toBeGreaterThan(3);
  expect(new Set(seen.map(([top]) => top)).size).toBeLessThanOrEqual(2); // it settles within a pixel
  const heights = seen.map(([, height]) => height);
  expect(Math.max(...heights)).toBeGreaterThan(Math.min(...heights));
});
