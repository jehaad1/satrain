import { mkdirSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { box, docSurface, openIn, pick, settled } from "./helpers.ts";
import { test } from "./test.ts";

const figures = (page: Page) => docSurface(page).locator("figure.satrain-image");
const image = (page: Page) => figures(page).first();
const tools = (page: Page) => page.locator(".satrain-media-tools");

/** A real PNG (drawn on a canvas) as bytes, so the content sniffer sees genuine magic numbers. */
async function png(page: Page, width = 320, height = 200): Promise<number[]> {
  return page.evaluate(
    async ([w, h]) => {
      const canvas = document.createElement("canvas");
      canvas.width = w ?? 320;
      canvas.height = h ?? 200;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      ctx.fillStyle = "#3b82f6";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
      return Array.from(new Uint8Array((await blob?.arrayBuffer()) ?? new ArrayBuffer(0)));
    },
    [width, height],
  );
}

/** Dispatch a paste/drop event carrying files on the document surface (as the browser would). */
async function sendFiles(
  page: Page,
  kind: "paste" | "drop",
  files: { name: string; type: string; bytes: number[] }[],
): Promise<void> {
  await page.evaluate(
    ([k, list]) => {
      const surface = document.querySelector<HTMLElement>(".pg-doc [contenteditable=true]");
      if (!surface) throw new Error("no surface");
      const dt = new DataTransfer();
      for (const f of list ?? [])
        dt.items.add(new File([new Uint8Array(f.bytes)], f.name, { type: f.type }));
      const rect = surface.getBoundingClientRect();
      const common = { bubbles: true, cancelable: true };
      const event =
        k === "paste"
          ? new ClipboardEvent("paste", { ...common, clipboardData: dt })
          : new DragEvent("drop", {
              ...common,
              dataTransfer: dt,
              clientX: rect.left + 40,
              clientY: rect.top + 40,
            });
      surface.dispatchEvent(event);
    },
    [kind, files] as const,
  );
}

const mediaTypes = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    window.__satrain?.["doc"]?.tiptap.state.doc.descendants((n) => {
      if (["image", "video", "audio", "file"].includes(n.type.name)) out.push(n.type.name);
    });
    return out;
  });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 1000 });
});

test.describe("uploads", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/?media");
    await expect(docSurface(page)).toBeVisible();
  });

  test("EC-MED-01 the slash menu opens the picker; the placeholder becomes the image; one undo removes it", async ({
    page,
  }) => {
    await docSurface(page).getByText("The end.").click();
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/image");
    const chooser = page.waitForEvent("filechooser");
    await page
      .getByRole("listbox", { name: "Insert a block" })
      .getByRole("option", { name: "Image" })
      .click();
    await (await chooser).setFiles({
      name: "cat.png",
      mimeType: "image/png",
      buffer: Buffer.from(await png(page)),
    });
    await expect(figures(page)).toHaveCount(1);
    await expect(image(page).locator("img")).toHaveAttribute("src", /^blob:/, { timeout: 5000 });
    await expect(image(page)).not.toHaveAttribute("data-upload-state", /.+/);
    await expect(image(page).locator("img")).toHaveJSProperty("complete", true);
    await expect(page.locator(".satrain-upload-row")).toHaveCount(0);
    await docSurface(page).press("ControlOrMeta+z");
    await expect(figures(page)).toHaveCount(0);
  });

  test("EC-MED-37 the line of an upload moves on the picture, and nothing under the text moves for it", async ({
    page,
  }) => {
    await docSurface(page).getByText("The end.").click();
    // What a person would see: every value the bar has while the row is there.
    await page.evaluate(() => {
      const seen: number[] = [];
      Object.assign(window, { barSeen: seen });
      const look = () => {
        const bar = document.querySelector<HTMLElement>(".satrain-media__progress");
        if (bar) seen.push(Number(bar.getAttribute("aria-valuenow")));
        if (document.querySelector<HTMLElement>(".satrain-upload-tray")) seen.push(Number.NaN);
        requestAnimationFrame(look);
      };
      look();
    });
    await sendFiles(page, "paste", [{ name: "image.png", type: "", bytes: await png(page) }]);
    await expect(image(page).locator("img")).toHaveAttribute("src", /^blob:/, { timeout: 5000 });
    await expect(page.locator(".satrain-upload-tray")).toHaveCount(0);
    const seen = await page.evaluate(() => (window as unknown as { barSeen: number[] }).barSeen);
    expect(new Set(seen).size).toBeGreaterThan(2);
    expect(seen).not.toContain(Number.NaN);
  });

  test("EC-MED-50 several files go up in their order; the cross on one stops it, undo brings it back and it goes on", async ({
    page,
  }) => {
    await docSurface(page).getByText("The end.").click();
    await page.keyboard.press("End");
    const bytes = await png(page);
    // The line is slow enough for a hand.
    await page.evaluate(() => {
      const wait = window.setTimeout.bind(window);
      Object.assign(window, {
        setTimeout: (run: () => void, ms?: number) => wait(run, ms === 120 ? 700 : ms),
      });
    });
    await sendFiles(page, "paste", [
      { name: "one.png", type: "image/png", bytes },
      { name: "two.png", type: "image/png", bytes },
      { name: "three.png", type: "image/png", bytes },
    ]);
    await expect(figures(page)).toHaveCount(3);
    const names = () =>
      page.evaluate(() => window.__satrain?.["doc"]?.uploads.list().map((r) => r.meta.name));
    expect(await names()).toEqual(["one.png", "two.png", "three.png"]);
    await figures(page).nth(1).getByRole("button", { name: "Cancel upload" }).click();
    await expect(figures(page)).toHaveCount(2);
    await page.keyboard.press("ControlOrMeta+z");
    await expect(figures(page)).toHaveCount(3);
    await expect(figures(page).locator("img[src^='blob:']")).toHaveCount(3, { timeout: 15_000 });
    await page.keyboard.press("ControlOrMeta+z");
    await expect(figures(page)).toHaveCount(0);
  });

  test("EC-MED-02 pasting a screenshot uploads it (named, sniffed by content)", async ({
    page,
  }) => {
    await docSurface(page).getByText("The end.").click();
    await sendFiles(page, "paste", [{ name: "image.png", type: "", bytes: await png(page) }]);
    await expect(image(page).locator("img")).toHaveAttribute("src", /^blob:/, { timeout: 5000 });
  });

  test("EC-MED-01 dropping several files inserts one placeholder per accepted file, in order; bad files are refused with a notice", async ({
    page,
  }) => {
    const bytes = await png(page);
    await sendFiles(page, "drop", [
      { name: "a.png", type: "image/png", bytes },
      {
        name: "doc.pdf",
        type: "application/pdf",
        bytes: [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x0a],
      },
      { name: "fake.png", type: "image/png", bytes: [1, 2, 3, 4, 5] },
    ]);
    await expect.poll(() => mediaTypes(page)).toEqual(["image", "file"]);
    await expect(page.getByText(/isn’t the kind of file it claims to be/)).toBeVisible();
    await expect(docSurface(page).locator(".satrain-file")).toContainText("doc.pdf");
  });

  test("EC-MED-12 EC-UND-04 undo removes the upload; redo brings the finished image back without re-uploading", async ({
    page,
  }) => {
    await docSurface(page).getByText("The end.").click();
    await sendFiles(page, "paste", [{ name: "a.png", type: "image/png", bytes: await png(page) }]);
    await expect(image(page).locator("img")).toBeVisible({ timeout: 5000 });
    await docSurface(page).press("ControlOrMeta+z");
    await expect(figures(page)).toHaveCount(0);
    await docSurface(page).press("ControlOrMeta+Shift+z");
    await expect(image(page).locator("img")).toHaveAttribute("src", /^blob:/);
  });

  for (const dir of ["rtl", "ltr"] as const) {
    test(`EC-MED-32 a file name sits beside its icon, the size at the far end; a long one keeps its extension (${dir})`, async ({
      page,
    }) => {
      const put = async (name: string): Promise<void> => {
        await page.evaluate(
          ({ n, d }) => {
            window.__satrain?.["doc"]?.setContent({
              type: "doc",
              attrs: { dir: d },
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: d === "rtl" ? "ملف:" : "A file:" }],
                },
                {
                  type: "file",
                  attrs: {
                    src: "https://cdn.test/s.pdf",
                    name: n,
                    size: 482133,
                    mime: "application/pdf",
                  },
                },
              ],
            });
          },
          { n: name, d: dir },
        );
        await expect(docSurface(page).locator(".satrain-file__link")).toHaveText(name);
      };
      const measure = () =>
        docSurface(page)
          .locator(".satrain-file")
          .evaluate((row) => {
            const rect = (el: Element | null) => {
              const r = el?.getBoundingClientRect();
              return { left: r?.left ?? 0, right: r?.right ?? 0 };
            };
            const icon = getComputedStyle(row, "::before");
            const cs = getComputedStyle(row);
            const pad = Number.parseFloat(cs.paddingInlineStart) || 0;
            const box = row.getBoundingClientRect();
            const iconEdge =
              cs.direction === "rtl"
                ? box.right -
                  Number.parseFloat(cs.borderRightWidth) -
                  pad -
                  Number.parseFloat(icon.width)
                : box.left +
                  Number.parseFloat(cs.borderLeftWidth) +
                  pad +
                  Number.parseFloat(icon.width);
            const base = row.querySelector(".satrain-file__base");
            return {
              rtl: cs.direction === "rtl",
              gap: Number.parseFloat(cs.columnGap) || 0,
              iconEdge,
              row: rect(row),
              link: rect(row.querySelector(".satrain-file__link")),
              ext: rect(row.querySelector(".satrain-file__ext")),
              size: rect(row.querySelector(".satrain-file__size")),
              base: rect(base),
              cut: base ? base.scrollWidth > base.clientWidth : false,
              fade: base ? getComputedStyle(base).maskImage : "",
              extText: row.querySelector(".satrain-file__ext")?.textContent ?? "",
              title: row.querySelector(".satrain-file__link")?.getAttribute("title") ?? "",
              label: row.querySelector(".satrain-file__link")?.getAttribute("aria-label") ?? "",
            };
          });
      // Wide: the short name is next to the icon on the start side; the size is at the other end of the row.
      await put("Syllabus fall 2026.pdf");
      const w = await measure();
      expect(w.rtl).toBe(dir === "rtl");
      const nameStart = w.rtl ? w.link.right : w.link.left;
      expect(Math.abs(Math.abs(nameStart - w.iconEdge) - w.gap)).toBeLessThan(2);
      const sizeFar = w.rtl ? w.size.left - w.row.left : w.row.right - w.size.right;
      expect(sizeFar).toBeLessThan(40);
      // A name that fits is drawn whole: no fade.
      expect(w.fade).toBe("none");
      // Narrow: a long name gives way in the middle; ".pdf" stays whole inside the name's box.
      await page.setViewportSize({ width: 380, height: 900 });
      const long = `Syllabus for the fall term of 2026 ${"with notes ".repeat(8)}final.pdf`;
      await put(long);
      // The fade waits for the name's scroll timeline, a frame after layout.
      if (await page.evaluate(() => CSS.supports("animation-timeline: scroll()")))
        await expect.poll(async () => (await measure()).fade).toContain("gradient");
      const n = await measure();
      expect(n.cut).toBe(true);
      // The cut end fades out and the extension follows it with no gap; the whole name stays in the tooltip and label.
      // (A browser without scroll timelines keeps the ellipsis.)
      const timelines = await page.evaluate(() => CSS.supports("animation-timeline: scroll()"));
      if (timelines) {
        // A Latin name fades at its right end in either page; the extension follows with no gap.
        expect(n.fade).toContain("to right");
        expect(Math.abs(n.ext.left - n.base.right)).toBeLessThan(0.5);
      }
      expect(n.title).toBe(long);
      expect(n.label).toBe(long);
      // An Arabic name fades at its left end, which is where it is cut.
      if (timelines) {
        await put(
          `ملاحظات محاضرة الأحياء الخلوية للأسبوع الثالث ${"مع الشرح والأمثلة ".repeat(12)}النهائية.pdf`,
        );
        await expect.poll(async () => (await measure()).fade).toContain("to left");
        const ar = await measure();
        expect(ar.cut).toBe(true);
        expect(ar.fade).toContain("to left");
        expect(Math.abs(ar.ext.right - ar.base.left)).toBeLessThan(0.5);
      }
      expect(n.extText).toBe(".pdf");
      expect(n.ext.left).toBeGreaterThanOrEqual(n.link.left - 0.5);
      expect(n.ext.right).toBeLessThanOrEqual(n.link.right + 0.5);
      expect(n.ext.right - n.ext.left).toBeGreaterThan(10);
    });
  }

  test("EC-MED-20 media tools: align, keyboard resize, alt text, delete", async ({ page }) => {
    await docSurface(page).getByText("The end.").click();
    await sendFiles(page, "paste", [{ name: "a.png", type: "image/png", bytes: await png(page) }]);
    await expect(image(page).locator("img")).toBeVisible({ timeout: 5000 });
    await image(page).locator(".satrain-media__frame").click();
    await expect(tools(page)).toBeVisible();
    await tools(page).getByRole("button", { name: "Center" }).click();
    await expect(image(page)).toHaveAttribute("data-align", "center");
    const wide = (await box(image(page))).width;
    await page.keyboard.press("Alt+ArrowLeft");
    await expect.poll(async () => (await box(image(page))).width).toBeLessThan(wide - 10);
    await tools(page).getByRole("button", { name: "Alternative text" }).click();
    await page.getByLabel("Alternative text").fill("A blue rectangle");
    await page.keyboard.press("Enter");
    await expect(image(page).locator("img")).toHaveAttribute("alt", "A blue rectangle");
    await image(page).locator(".satrain-media__frame").click();
    await tools(page).getByRole("button", { name: "Remove" }).click();
    await expect(figures(page)).toHaveCount(0);
  });

  test("EC-MED-20 Alt and right is wider in an Arabic page too", async ({ page }) => {
    await openIn(page, "ar");
    await docSurface(page).locator("p").last().click();
    await sendFiles(page, "paste", [{ name: "a.png", type: "image/png", bytes: await png(page) }]);
    await expect(image(page).locator("img")).toBeVisible({ timeout: 5000 });
    await image(page).locator(".satrain-media__frame").click();
    await expect(tools(page)).toBeVisible();
    const wide = (await box(image(page))).width;
    await page.keyboard.press("Alt+ArrowLeft");
    await expect.poll(async () => (await box(image(page))).width).toBeLessThan(wide - 10);
    const narrow = (await box(image(page))).width;
    await page.keyboard.press("Alt+ArrowRight");
    await expect.poll(async () => (await box(image(page))).width).toBeGreaterThan(narrow + 10);
  });

  test("EC-MED-20 the alternative text is written when its field is left; Escape takes it back", async ({
    page,
  }) => {
    await docSurface(page).getByText("The end.").click();
    await sendFiles(page, "paste", [{ name: "a.png", type: "image/png", bytes: await png(page) }]);
    const picture = image(page).locator("img");
    await expect(picture).toBeVisible({ timeout: 5000 });
    const field = page.getByRole("textbox", { name: "Alternative text" });
    const ask = async (): Promise<void> => {
      await image(page).locator(".satrain-media__frame").click();
      await tools(page).getByRole("button", { name: "Alternative text" }).click();
      await expect(field).toBeFocused();
    };
    await ask();
    await field.fill("A blue rectangle");
    await docSurface(page).getByText("The end.").click();
    await expect(field).toHaveCount(0);
    await expect(picture).toHaveAttribute("alt", "A blue rectangle");
    await ask();
    await field.fill("Something else");
    await page.keyboard.press("Escape");
    await expect(field).toHaveCount(0);
    await expect(picture).toHaveAttribute("alt", "A blue rectangle");
    await page.evaluate(() => window.__satrain?.["doc"]?.commands.undo());
    await expect(picture).not.toHaveAttribute("alt", "A blue rectangle");
    await expect(picture).toBeVisible(); // one step for the words, none for the picture
  });

  test("EC-MED-20 dragging the bar at the side resizes by percentage (LTR)", async ({ page }) => {
    await docSurface(page).getByText("The end.").click();
    await sendFiles(page, "paste", [{ name: "a.png", type: "image/png", bytes: await png(page) }]);
    await image(page).locator(".satrain-media__frame").click();
    const handle = page.getByRole("slider", { name: "Resize" });
    await expect(handle).toBeVisible();
    const before = (await box(image(page))).width;
    const h = await box(handle);
    await page.mouse.move(h.left + h.width / 2, h.top + h.height / 2);
    await page.mouse.down();
    await page.mouse.move(h.left - 80, h.top + 2, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => (await box(image(page))).width).toBeLessThan(before - 40);
    const pct = await page.evaluate(() => {
      const n = window.__satrain?.["doc"]?.tiptap.state.doc.firstChild;
      let w: unknown = null;
      window.__satrain?.["doc"]?.tiptap.state.doc.descendants((x) => {
        if (x.type.name === "image") w = x.attrs["width"];
      });
      return [n?.type.name, w];
    });
    expect(typeof pct[1]).toBe("number");
  });
});

test.describe("failed uploads", () => {
  test("EC-MED-09 a failed upload shows an error placeholder; Retry completes it", async ({
    page,
  }) => {
    await page.goto("/?media=fail");
    await docSurface(page).getByText("The end.").click();
    await sendFiles(page, "paste", [{ name: "a.png", type: "image/png", bytes: await png(page) }]);
    await expect(image(page)).toHaveAttribute("data-upload-state", "failed", { timeout: 5000 });
    await image(page).getByRole("button", { name: "Retry" }).click();
    await expect(image(page).locator("img")).toHaveAttribute("src", /^blob:/, { timeout: 5000 });
  });
});

test("EC-MED-36 with no uploader set a pasted picture is in the page at once and stays in the document", async ({
  page,
}) => {
  await page.goto("/");
  await docSurface(page).getByText("The end.").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/image");
  await expect(page.getByRole("option", { name: "Image" }).first()).toBeVisible();
  await page.keyboard.press("Escape");
  await sendFiles(page, "paste", [{ name: "a.png", type: "image/png", bytes: await png(page) }]);
  const picture = docSurface(page).locator("img").last();
  await expect(picture).toHaveAttribute("src", /^data:image\/png;base64,/);
  await expect(picture).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(docSurface(page).locator('img[src^="data:"]')).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) {
  for (const lang of ["en", "ar"] as const) {
    test(`EC-MED-22 media blocks are accessible ${theme}/${lang}`, async ({ page }) => {
      await page.goto("/?media=fail");
      await pick(page, "Theme", theme);
      await openIn(page, lang);
      const bytes = await png(page);
      await docSurface(page).click();
      await sendFiles(page, "paste", [
        { name: "a.png", type: "image/png", bytes },
        {
          name: "report.pdf",
          type: "application/pdf",
          bytes: [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x0a],
        },
      ]);
      await expect(image(page)).toHaveAttribute("data-upload-state", "failed", { timeout: 5000 });
      await page.waitForTimeout(600);
      await image(page).locator(".satrain-media__frame").click();
      await expect(tools(page)).toBeVisible();
      await settled(page);
      const results = await new AxeBuilder({ page }).include(".pg-doc").analyze();
      expect(results.violations).toEqual([]);
      mkdirSync(".screenshots/media", { recursive: true });
      await page.screenshot({
        path: `.screenshots/media/media-${theme}-${lang}.png`,
        fullPage: true,
      });
    });
  }
}
