import { expect, type Locator, type Page, test } from "@playwright/test";
import { docSurface, pick } from "./helpers.ts";

/** How selected blocks and selected words look: one mark, seen clearly, and no box in a box. */
type Json = Record<string, unknown>;
const p = (text: string): Json => ({ type: "paragraph", content: [{ type: "text", text }] });
const wrap = (type: string, ...content: Json[]): Json => ({ type, content });

async function open(page: Page, theme: "light" | "dark", ...content: Json[]): Promise<void> {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: theme });
  await page.goto("/");
  await pick(page, "Theme", theme);
  await expect(docSurface(page)).toBeVisible();
  await page.evaluate((json) => window.__satrain?.["doc"]?.setContent(json as never), {
    type: "doc",
    content,
  });
}

/** Contrast of the frame of `el` with the page it stands on, painted on a canvas so any color notation counts. */
const frameContrast = (el: Locator): Promise<number> =>
  el.evaluate((node) => {
    const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("no canvas");
    const light = (color: string): number => {
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0] = [...ctx.getImageData(0, 0, 1, 1).data].map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const page = node.closest<HTMLElement>(".satrain-root");
    if (!page) throw new Error("no root");
    const probe = page.appendChild(document.createElement("i"));
    probe.style.background = "var(--satrain-bg)";
    const ground = light(getComputedStyle(probe).backgroundColor);
    probe.remove();
    const frame = light(getComputedStyle(node).outlineColor);
    return (Math.max(ground, frame) + 0.05) / (Math.min(ground, frame) + 0.05);
  });

for (const theme of ["light", "dark"] as const) {
  test(`EC-SEL-25 a selected callout, code block and tinted line keep their color and are framed clearly (${theme})`, async ({
    page,
  }) => {
    const code = { type: "codeBlock", content: [{ type: "text", text: "a = 1" }] };
    await open(page, theme, p("one"), wrap("callout", p("note")), code);
    const parts = [
      docSurface(page).locator(".satrain-callout"),
      docSurface(page).locator(".satrain-code"),
    ];
    const color = (el: Locator): Promise<string> =>
      el.evaluate((e) => getComputedStyle(e).backgroundColor);
    const before = await Promise.all(parts.map(color));
    await page.evaluate(() => {
      const editor = window.__satrain?.["doc"];
      editor?.focus();
      editor?.blocks.select(editor.blocks.list({ depth: 0 }).map((b) => b.id));
    });
    for (const part of parts) {
      await expect(part).toHaveCSS("background-image", "none");
      await expect(part).toHaveCSS("outline-style", "solid");
      expect(await frameContrast(part)).toBeGreaterThan(3);
    }
    expect(await Promise.all(parts.map(color))).toEqual(before);
  });

  test(`EC-SEL-41 Esc in a callout of one line selects the callout; in a longer one a bar marks the line (${theme})`, async ({
    page,
  }) => {
    await open(
      page,
      theme,
      wrap("callout", p("alone")),
      wrap("callout", p("first"), p("second")),
      wrap("blockquote", p("said")),
    );
    const text = (t: string) => docSurface(page).getByText(t, { exact: true });
    const selected = docSurface(page).locator(".satrain-block-selected");
    await text("alone").click();
    await page.keyboard.press("Escape");
    await expect(selected).toHaveCount(1);
    await expect(selected).toHaveClass(/satrain-callout/);
    await text("said").click();
    await page.keyboard.press("Escape");
    await expect(selected).toHaveCount(1);
    expect(await selected.evaluate((e) => e.tagName)).toBe("BLOCKQUOTE");
    await text("second").click();
    await page.keyboard.press("Escape");
    await expect(selected).toHaveText("second");
    await expect(selected).toHaveCSS("background-image", "none");
    await expect(selected).toHaveCSS("box-shadow", "none");
    expect(await selected.evaluate((e) => getComputedStyle(e, "::after").width)).toBe("2px");
    await page.keyboard.press("Escape");
    await expect(selected).toHaveClass(/satrain-callout/);
  });
}

test("EC-SEL-41 Esc in the empty body of a toggle selects the toggle", async ({ page }) => {
  await open(page, "light", {
    type: "toggle",
    content: [
      { type: "toggleSummary", content: [{ type: "text", text: "Title" }] },
      { type: "toggleContent", content: [{ type: "paragraph" }] },
    ],
  });
  await docSurface(page).getByText("Title").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter"); // opens it, the caret is in its body
  await page.keyboard.press("Escape");
  const selected = docSurface(page).locator(".satrain-block-selected");
  await expect(selected).toHaveCount(1);
  await expect(selected).toContainText("Title");
});

test("EC-SEL-42 words selected across equations: one tint over each whole equation", async ({
  page,
}) => {
  const latex = "d \\approx \\sqrt{2Rh}";
  await open(
    page,
    "light",
    {
      type: "paragraph",
      content: [
        { type: "text", text: "See " },
        { type: "mathInline", attrs: { latex } },
        { type: "text", text: " there" },
      ],
    },
    { type: "mathBlock", attrs: { latex } },
    p("End"),
  );
  const inline = docSurface(page).locator("span.satrain-math");
  const block = docSurface(page).locator("div.satrain-math");
  await expect(block.locator("math")).toBeVisible();
  await docSurface(page).getByText("End", { exact: true }).click();
  await expect(inline).not.toHaveAttribute("data-marked");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+a");
  await expect(inline).toHaveAttribute("data-marked");
  await expect(block).toHaveAttribute("data-marked");
  // The marks of the browser on single symbols are off, the one of the equation is there.
  const symbol = block.locator("math *").first();
  expect(await symbol.evaluate((e) => getComputedStyle(e, "::selection").backgroundColor)).toMatch(
    /rgba\(0, 0, 0, 0\)|transparent/,
  );
  await expect(block.locator("math")).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.keyboard.press("ArrowRight");
  await expect(inline).not.toHaveAttribute("data-marked");
});
