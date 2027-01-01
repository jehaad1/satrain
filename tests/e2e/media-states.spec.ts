import { expect, type Page } from "@playwright/test";
import { box, docSurface, openIn } from "./helpers.ts";
import { test } from "./test.ts";

/** Paste one picture drawn on a canvas into the first editor of the page. */
async function pastePicture(page: Page, width = 320, height = 200, name = "a.png"): Promise<void> {
  await page.evaluate(
    async ([w, h, n]) => {
      const canvas = document.createElement("canvas");
      canvas.width = Number(w);
      canvas.height = Number(h);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("no canvas");
      ctx.fillStyle = "#3b82f6";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
      const dt = new DataTransfer();
      if (blob) dt.items.add(new File([blob], String(n), { type: "image/png" }));
      const at =
        document.querySelector<HTMLElement>(".pg-doc [contenteditable=true]") ??
        document.querySelector<HTMLElement>("[contenteditable=true]");
      at?.dispatchEvent(
        new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt }),
      );
    },
    [width, height, name] as const,
  );
}

const figure = (page: Page) => page.locator("figure.satrain-image").first();
const frame = (page: Page) => figure(page).locator(".satrain-media__frame");

/** `<Editor />` and nothing else, with one line and the caret under it. */
async function bare(page: Page, query = ""): Promise<void> {
  await page.goto(`/bare.html${query}`);
  const text = page.locator(".ProseMirror").first();
  await text.click();
  await page.keyboard.type("Before");
  await page.keyboard.press("Enter");
}

test("EC-MED-17 a picture is seen from the first moment and never leaves an empty place", async ({
  page,
}) => {
  let arrive: () => void = () => undefined;
  const arrived = new Promise<void>((r) => {
    arrive = r;
  });
  await page.route("**/cdn/slow.png*", async (route) => {
    await arrived;
    const picture = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGP8z8Dwn4EIwMRAIhh6CgAmoQEC4eLQ/QAAAABJRU5ErkJggg==",
      "base64",
    );
    await route.fulfill({ status: 200, contentType: "image/png", body: picture });
  });
  await page.goto("/?media=slow");
  await docSurface(page).getByText("The end.").click();
  await pastePicture(page);
  await expect(figure(page)).toHaveAttribute("data-upload-state", "uploading");
  const preview = figure(page).locator(".satrain-media__preview");
  await expect(preview).toHaveCSS("background-image", /blob:/);
  await expect(figure(page).getByRole("progressbar", { name: "Uploading" })).toBeAttached();
  const place = await box(frame(page));
  // Uploaded, and its address answers slowly: the local picture stands in the same place until then.
  await expect(figure(page).locator("img")).toHaveAttribute("src", /slow\.png/);
  await page.waitForTimeout(400);
  await expect(frame(page)).toHaveCSS("background-image", /blob:/);
  expect(await box(frame(page))).toEqual(place);
  arrive();
  await expect(figure(page)).toHaveAttribute("data-load-state", "ready");
  await expect(frame(page)).not.toHaveCSS("background-image", /blob:/);
});

test("EC-MED-17 no empty box is drawn before the picture", async ({ page }) => {
  await page.goto("/?media");
  await docSurface(page).getByText("The end.").click();
  await pastePicture(page); // the first one fetches the code of uploads
  await expect(figure(page).locator("img")).toBeVisible();
  const watched = page.evaluate(
    () =>
      new Promise<{ seen: number; empty: number }>((done) => {
        const count = { seen: 0, empty: 0 };
        const start = performance.now();
        const look = (): void => {
          for (const el of document.querySelectorAll<HTMLElement>("figure[data-upload-state]")) {
            count.seen += 1;
            if (!el.querySelector(".satrain-media__preview, img")) count.empty += 1;
          }
          if (performance.now() - start < 2500) requestAnimationFrame(look);
          else done(count);
        };
        look();
      }),
  );
  await pastePicture(page, 300, 180, "b.png");
  const { seen, empty } = await watched;
  expect(seen).toBeGreaterThan(0);
  expect(empty).toBe(0);
});

for (const lang of ["en", "ar"] as const)
  test(`EC-MED-09 a failed upload keeps the picture, says it once and is tried again in its place (${lang})`, async ({
    page,
  }) => {
    await page.goto("/?media=fail");
    await openIn(page, lang);
    await docSurface(page).locator("p").first().click();
    await pastePicture(page, 640, 400, "tide.png");
    await expect(figure(page)).toHaveAttribute("data-upload-state", "failed", { timeout: 5000 });
    await expect(figure(page).locator(".satrain-media__preview")).toBeVisible();
    await expect(page.locator(".satrain-toast")).toHaveCount(0);
    const again = figure(page).getByRole("button", {
      name: lang === "ar" ? "إعادة المحاولة" : "Retry",
    });
    await expect(again).toBeVisible();
    // Selected too: the button stands in the picture, and nowhere else on the page.
    await figure(page)
      .locator(".satrain-media__frame")
      .click({ position: { x: 12, y: 60 } });
    await expect(figure(page)).toHaveClass(/ProseMirror-selectednode/);
    await expect(page.locator(".satrain-media-tools[data-ready]")).toBeVisible();
    await expect(
      page.getByRole("button", { name: lang === "ar" ? "إعادة المحاولة" : "Retry" }),
    ).toHaveCount(1);
    await again.click();
    await expect(figure(page).locator("img")).toHaveAttribute("src", /^blob:/, { timeout: 5000 });
    await expect(again).toHaveCount(0);
  });

test("EC-MED-09 an upload that fails out of sight is told in a message", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 400 });
  await page.goto("/?media=fail");
  await docSurface(page).getByText("The end.").click();
  await pastePicture(page);
  await expect(figure(page)).toHaveAttribute("data-upload-state", "uploading");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.locator(".satrain-toast")).toContainText("a.png");
});

test("EC-MED-45 a picture has its own size: small, tall and wide", async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 760 });
  for (const [w, h] of [
    [64, 64],
    [900, 1600],
    [1600, 300],
  ] as const) {
    await bare(page);
    await pastePicture(page, w, h);
    const img = figure(page).locator("img");
    await expect(img).toBeVisible();
    const shown = await box(img);
    const place = await box(frame(page));
    expect(place.height).toBeCloseTo(shown.height, 0); // no empty space in its frame
    expect(place.width).toBeCloseTo(shown.width, 0);
    expect(shown.width / shown.height).toBeCloseTo(w / h, 1);
    expect(shown.width).toBeLessThanOrEqual(w);
    expect(shown.height).toBeLessThanOrEqual(760 * 0.8 + 1);
  }
});

test("EC-MED-46 a picture above a heading brings an empty line; one undo takes both", async ({
  page,
}) => {
  await page.goto("/?media");
  const text = docSurface(page);
  await text.locator("> p").first().click();
  await page.keyboard.press("ControlOrMeta+ArrowRight");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  const below = text.getByRole("heading", { name: "Built for every script" });
  const blocks = await text.locator("> *").count();
  await pastePicture(page);
  await expect(figure(page)).toBeVisible();
  await page.keyboard.type("after");
  await expect(below).toHaveText("Built for every script");
  await expect(text.locator("figure + p")).toHaveText("after");
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(figure(page)).toHaveCount(0);
  await expect(text.locator("> *")).toHaveCount(blocks);
});

test("EC-MED-17 the text under a picture that goes up does not move once", async ({ page }) => {
  await page.goto("/?media");
  const text = docSurface(page);
  await text.locator("> p").first().click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/image");
  await expect(page.getByRole("option", { name: "Image", exact: true })).toBeVisible();
  await page.waitForTimeout(400); // the lines have come to rest
  const watched = page.evaluate(
    () =>
      new Promise<number[]>((done) => {
        const places = new Set<number>();
        let since = 0;
        const look = (): void => {
          const fig = document.querySelector<HTMLElement>(".pg-doc figure");
          const last = document.querySelector<HTMLElement>(".pg-doc .ProseMirror > :last-child");
          if (fig && last) {
            since ||= performance.now();
            places.add(Math.round(last.getBoundingClientRect().top + window.scrollY));
          }
          if (since && performance.now() - since > 1500) done([...places]);
          else requestAnimationFrame(look);
        };
        look();
      }),
  );
  const chooser = page.waitForEvent("filechooser");
  await page.evaluate(() => 0); // the page is told to hand over its file window before the key opens it
  await page.keyboard.press("Enter");
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 300;
    return canvas.toDataURL("image/png").split(",")[1] ?? "";
  });
  await (await chooser).setFiles({
    name: "a.png",
    mimeType: "image/png",
    buffer: Buffer.from(png, "base64"),
  });
  expect(await watched).toHaveLength(1);
});

test("EC-MED-17 a picture with a caption at the end of a page gets another width, place or name: the page stays", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1000, height: 260 });
  await bare(page);
  await pastePicture(page);
  await expect(figure(page).locator("img")).toBeVisible();
  /** Changes the picture at the end of the page; where the page stood in every frame, and where its end is after. */
  const change = (attrs: object, words = ""): Promise<{ seen: number[]; end: number }> =>
    page.evaluate(
      async ([next, text]) => {
        const editor = Object.values(window.__satrain ?? {})[0];
        if (!editor) throw new Error("no editor");
        const end = (): number => document.documentElement.scrollHeight - window.innerHeight;
        const frame = (): Promise<unknown> => new Promise(requestAnimationFrame);
        window.scrollTo(0, end());
        await frame();
        const { state } = editor.tiptap;
        const { tr } = state;
        state.doc.forEach((node, at) => {
          if (node.type.name !== "image") return;
          if (text) tr.insertText(text, at + 1);
          else tr.setNodeMarkup(at, null, { ...node.attrs, ...next });
        });
        editor.tiptap.view.dispatch(tr);
        const seen: number[] = [];
        for (let i = 0; i < 12; i++) {
          await frame();
          seen.push(Math.round(window.scrollY));
        }
        return { seen, end: Math.round(end()) };
      },
      [attrs, words] as const,
    );
  await change({}, "Low tide");
  // It only gets smaller or keeps its size, so the end of the page is where the page stands.
  for (const attrs of [
    { width: 40 },
    { width: 30 },
    { align: "center" },
    { align: "end" },
    { alt: "Tide" },
  ]) {
    const { seen, end } = await change(attrs);
    expect(end).toBeGreaterThan(100);
    // In the first frame Safari may still tell the old place, further down.
    for (const y of seen) expect(end - y, JSON.stringify(attrs)).toBeLessThanOrEqual(1);
  }
});

test("EC-MED-46 whoever adds a picture writes on under it", async ({ page }) => {
  await bare(page);
  await pastePicture(page);
  await expect(figure(page).locator("img")).toBeVisible();
  await page.keyboard.type("After");
  await expect(page.locator(".ProseMirror > *")).toHaveText(["Before", "", "After"]);
});

test("EC-MED-22 a caption is written where it stands; Enter goes on under it, Escape selects the picture", async ({
  page,
}) => {
  await bare(page);
  await pastePicture(page);
  await frame(page).click();
  const caption = figure(page).locator("figcaption");
  // Only selected, the picture shows no empty line: its tools open one.
  await expect(caption).toBeHidden();
  await page.getByRole("button", { name: "Caption", exact: true }).click();
  await expect(caption).toBeVisible();
  await page.keyboard.type("The tide");
  await expect(caption).toHaveText("The tide");
  await page.keyboard.press("Escape");
  await expect(figure(page)).toHaveClass(/selectednode|block-selected/);
  await caption.click();
  await page.keyboard.press("Enter");
  await page.keyboard.type("Next");
  await expect(page.locator(".ProseMirror > *")).toHaveText(["Before", "The tide", "Next"]);
});

test("EC-SEL-40 letters typed on a selected picture become its caption and take nothing away", async ({
  page,
}) => {
  await bare(page);
  await pastePicture(page);
  await frame(page).click();
  await expect(figure(page)).toHaveClass(/ProseMirror-selectednode/);
  await page.keyboard.type("Tide");
  await expect(figure(page).locator("img")).toBeVisible();
  await expect(figure(page).locator("figcaption")).toHaveText("Tide");
});

/** A page with words above and below each kind of media. */
async function between(page: Page, lang: "en" | "ar"): Promise<void> {
  await page.goto("/?media");
  await expect(docSurface(page)).toBeVisible();
  await openIn(page, lang);
  await page.evaluate(() => {
    const words = {
      type: "paragraph",
      content: [{ type: "text", text: "Words above and below which nothing may cover ever" }],
    };
    const picture = (width: number, height: number, attrs = {}): object => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      canvas.getContext("2d")?.fillRect(0, 0, width, height);
      const src = canvas.toDataURL();
      const size = { naturalWidth: width, naturalHeight: height, aspectRatio: width / height };
      return { type: "image", attrs: { src, ...size, ...attrs } };
    };
    const media = [
      picture(900, 500),
      picture(64, 64),
      picture(900, 60),
      picture(300, 90, { align: "center" }),
      { type: "video", attrs: { src: "/cdn/none.mp4", aspectRatio: 1.78 } },
      { type: "audio", attrs: { src: "/cdn/none.mp3" } },
      { type: "file", attrs: { src: "/cdn/none.pdf", name: "Quarterly report.pdf", size: 9000 } },
    ];
    window.__satrain?.["doc"]?.setContent({
      type: "doc",
      content: [words, ...media.flatMap((m) => [m, words])],
    } as never);
  });
}

for (const lang of ["en", "ar"] as const)
  test(`EC-MED-47 the tools of a selected picture, video, sound or file never cover words (${lang})`, async ({
    page,
  }) => {
    await between(page, lang);
    const media = docSurface(page).locator("figure, .satrain-file");
    await expect(media).toHaveCount(7);
    const bar = page.locator(".satrain-media-tools[data-ready]");
    for (let i = 0; i < 7; i++) {
      const block = media.nth(i);
      await block.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await page.waitForTimeout(100); // the handles of the one before go along a frame later
      const audio = (await block.getAttribute("class"))?.includes("audio") === true;
      const at = await box(block);
      const page0 = await docSurface(page).evaluate((el) => el.scrollHeight);
      const x = audio ? (lang === "ar" ? 20 : at.width - 20) : at.width / 2;
      await page.mouse.click(at.left + x, at.top + Math.min(at.height / 2, 30));
      await expect(block).toHaveClass(/ProseMirror-selectednode/);
      await expect(bar, `block ${i}`).toBeVisible();
      // Selecting moved nothing (EC-MED-22).
      expect(await docSurface(page).evaluate((el) => el.scrollHeight)).toBe(page0);
      await expect
        .poll(() =>
          page.evaluate(() => {
            const tools = document
              .querySelector<HTMLElement>(".satrain-media-tools[data-ready]")
              ?.getBoundingClientRect();
            const text = document.querySelector<HTMLElement>(".pg-doc .ProseMirror");
            if (!tools || !text) return ["no tools"];
            const covered: string[] = [];
            const walk = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
            while (walk.nextNode()) {
              const range = document.createRange();
              range.selectNodeContents(walk.currentNode);
              for (const r of range.getClientRects())
                if (
                  r.width > 1 &&
                  r.right > tools.left + 1 &&
                  r.left < tools.right - 1 &&
                  r.bottom > tools.top + 1 &&
                  r.top < tools.bottom - 1
                )
                  covered.push(walk.currentNode.textContent ?? "");
            }
            return covered;
          }),
        )
        .toEqual([]);
    }
  });

test("EC-MED-25 a press on a file selects it and never leaves the page", async ({ page }) => {
  await between(page, "en");
  const file = docSurface(page).locator(".satrain-file");
  let saved = 0;
  page.on("download", () => {
    saved += 1;
  });
  await file.locator("a").click();
  await expect(file).toHaveClass(/ProseMirror-selectednode/);
  await expect(page).toHaveURL(/\?media$/);
  await page.waitForTimeout(500);
  expect(saved).toBe(0); // nor is the file saved to the disk
  await expect(file.locator("a")).toHaveAttribute("target", "_blank");
});

for (const width of [100, null])
  test(`EC-MED-47 the tools stay in sight while a tall picture scrolls by, and leave with its foot (${width === null ? "beside it" : "on it"})`, async ({
    page,
  }) => {
    await page.goto("/?media");
    await expect(docSurface(page)).toBeVisible();
    await page.evaluate((wide) => {
      const canvas = document.createElement("canvas");
      canvas.width = 700;
      canvas.height = 1500;
      canvas.getContext("2d")?.fillRect(0, 0, 700, 1500);
      const lines = Array.from({ length: 40 }, () => ({
        type: "paragraph",
        content: [{ type: "text", text: "Words" }],
      }));
      const attrs = { src: canvas.toDataURL(), naturalWidth: 700, naturalHeight: 1500 };
      const image = { type: "image", attrs: { ...attrs, aspectRatio: 700 / 1500, width: wide } };
      window.__satrain?.["doc"]?.setContent({ type: "doc", content: [image, ...lines] } as never);
    }, width);
    const picture = figure(page).locator(".satrain-media__frame");
    await picture.click({ position: { x: 200, y: 100 } });
    const bar = page.locator(".satrain-media-tools[data-ready]");
    await expect(bar).toBeVisible();
    const height = page.viewportSize()?.height ?? 0;
    const scrollTo = (top: number): Promise<void> =>
      picture.evaluate((el, to) => {
        window.scrollBy({ top: el.getBoundingClientRect().top - to, behavior: "instant" });
      }, top);
    await scrollTo(-250);
    await expect
      .poll(async () => {
        const at = await box(bar);
        return at.top >= 0 && at.bottom <= height / 2;
      })
      .toBe(true);
    const size = await box(picture);
    await scrollTo(-size.height - 60);
    await expect(bar).toHaveCount(0);
  });

test("EC-MED-47 EC-MED-61 a pressed video leaves the keys with the editor", async ({ page }) => {
  await between(page, "en");
  const video = docSurface(page).locator("figure.satrain-video");
  await video.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const at = await box(video);
  await page.mouse.click(at.left + at.width / 2, at.top + 30);
  await expect(video).toHaveClass(/ProseMirror-selectednode/);
  await expect(page.locator(".satrain-media-tools[data-ready]")).toBeVisible();
  await expect(docSurface(page)).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect(video).toHaveCount(0);
});

for (const lang of ["en", "ar"] as const)
  test(`EC-MED-48 the lines of a caption follow the place of a small picture; a wide one keeps them in the middle (${lang})`, async ({
    page,
  }) => {
    await page.route("**/tiny.svg", (route) =>
      route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"/>',
      }),
    );
    await between(page, lang);
    await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 64;
      const caption = [
        { type: "text", text: "Words of a caption that need three lines. ".repeat(3).trim() },
      ];
      const picture = (attrs: object): object => ({
        type: "image",
        attrs: { src: canvas.toDataURL(), naturalWidth: 64, aspectRatio: 1, ...attrs },
        content: caption,
      });
      window.__satrain?.["doc"]?.setContent({
        type: "doc",
        content: [
          picture({}),
          picture({ align: "start" }),
          picture({ align: "center" }),
          picture({ align: "end" }),
          picture({ naturalWidth: 500, aspectRatio: 5 }),
          // An address that was pasted: nothing is known of it before it is here.
          { type: "image", attrs: { src: "/tiny.svg", align: "end" }, content: caption },
        ],
      } as never);
    });
    await docSurface(page).locator("figure").last().scrollIntoViewIfNeeded(); // it is fetched when it is near
    await expect(docSurface(page).locator("figure").last()).toHaveAttribute("data-ratio", "1");
    const places = await docSurface(page)
      .locator("figure")
      .evaluateAll((all) =>
        all.map((figure) => {
          const at = figure.querySelector("img")?.getBoundingClientRect() ?? new DOMRect();
          // Lines from their words: the space at the end of a line hangs out of it.
          const lines: DOMRect[] = [];
          const text = figure.querySelector("figcaption")?.firstChild;
          for (const word of (text?.textContent ?? "").matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(text as Text, word.index);
            range.setEnd(text as Text, word.index + word[0].length);
            const r = range.getBoundingClientRect();
            const line = lines.find((l) => Math.abs(l.top - r.top) < 4);
            if (!line) lines.push(r);
            else {
              const right = Math.max(line.right, r.right);
              line.x = Math.min(line.left, r.left);
              line.width = right - line.x;
            }
          }
          const near = (a: number, b: number): boolean => Math.abs(a - b) <= 2;
          const every = (is: (r: DOMRect) => boolean): boolean =>
            lines.length > 1 && lines.every(is);
          const right = every((r) => near(r.right, at.right));
          if (every((r) => near(r.left, at.left))) return "left";
          if (right) return "right";
          return every((r) => near(r.left + r.right, at.left + at.right)) ? "middle" : "nowhere";
        }),
      );
    const [start, end] = lang === "ar" ? ["right", "left"] : ["left", "right"];
    expect(places).toEqual([start, start, "middle", end, "middle", end]);
  });

for (const lang of ["en", "ar"] as const)
  test(`EC-MED-49 the tools of a picture and the bars that resize it never cover each other (${lang})`, async ({
    page,
  }) => {
    await between(page, lang);
    const over = () =>
      page.evaluate(() => {
        const at = (el: Element): DOMRect => el.getBoundingClientRect();
        const tools = [...document.querySelectorAll(".satrain-media-tools[data-ready]")].map(at);
        const bars = [...document.querySelectorAll(".satrain-media-handle[data-ready]")].map(at);
        if (tools.length !== 1) return `tools: ${tools.length}, bars: ${bars.length}`;
        return tools.some((t) =>
          bars.some(
            (b) =>
              b.left < t.right - 0.5 &&
              b.right > t.left + 0.5 &&
              b.top < t.bottom - 0.5 &&
              b.bottom > t.top + 0.5,
          ),
        );
      });
    for (const height of [40, 100, 130, 160, 220]) {
      await page.evaluate((h) => {
        const canvas = document.createElement("canvas");
        canvas.width = 700;
        canvas.height = h;
        const attrs = { src: canvas.toDataURL(), naturalWidth: 700, aspectRatio: 700 / h };
        window.__satrain?.["doc"]?.setContent({
          type: "doc",
          content: [{ type: "image", attrs }, { type: "paragraph" }],
        } as never);
      }, height);
      const picture = await box(docSurface(page).locator("img"));
      // Away from the tools, and never the same place: two presses there are a double click.
      const away = 50 + height;
      await page.mouse.click(
        lang === "ar" ? picture.right - away : picture.left + away,
        picture.top + 5,
      );
      await expect(page.locator(".satrain-media-handle[data-ready]")).toHaveCount(2);
      await expect.poll(over, `${height} px tall`).toBe(false);
    }
    // A tall one that scrolls by: the tools stay in sight and make room when the bar comes level with them.
    await page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 700;
      const attrs = { src: canvas.toDataURL(), naturalWidth: 700, aspectRatio: 1 };
      const line = { type: "paragraph" };
      window.__satrain?.["doc"]?.setContent({
        type: "doc",
        content: [{ type: "image", attrs }, ...Array.from({ length: 30 }, () => line)],
      } as never);
    });
    const tall = await box(docSurface(page).locator("img"));
    await page.mouse.click(tall.left + 60, tall.top + 60);
    await expect.poll(over).toBe(false);
    for (let i = 0; i < 25; i++) {
      await page.mouse.wheel(0, 24);
      await page.waitForTimeout(60);
      if ((await box(docSurface(page).locator("img"))).bottom < 120) break;
      expect(await over(), `scrolled ${i * 24}`).toBe(false);
    }
  });

for (const lang of ["en", "ar"] as const) {
  test(`EC-MED-09 without a connection a picture waits in its place and goes up by itself (${lang})`, async ({
    page,
  }) => {
    // The page is told, and nothing else is cut: WebKit's own offline mode also refuses to read a picked file.
    const connection = (on: boolean): Promise<void> =>
      page.evaluate((onLine) => {
        Object.defineProperty(navigator, "onLine", { configurable: true, value: onLine });
        window.dispatchEvent(new Event(onLine ? "online" : "offline"));
      }, on);
    await page.goto(`/?media=fail${lang === "ar" ? "&rtl" : ""}`);
    await docSurface(page).locator("p").last().click();
    await pastePicture(page); // the code of uploads comes with the first file
    await expect(figure(page).locator(".satrain-media__retry")).toBeVisible();
    await connection(false);
    await pastePicture(page, 320, 200, "b.png");
    const waits = page.locator("figure.satrain-image", {
      hasText: lang === "ar" ? "بانتظار الاتصال بالإنترنت" : "Waiting for connection",
    });
    await expect(waits).toHaveCount(1);
    await expect(waits.locator(".satrain-media__retry")).toHaveCount(0);
    await expect(waits.locator(".satrain-media__cancel")).toBeVisible();
    await expect(waits.locator(".satrain-media__progress")).toBeHidden();
    await connection(true);
    await expect(page.locator("figure.satrain-image img[src^='blob:']")).toHaveCount(2);
    await expect(page.locator("[data-upload-state]")).toHaveCount(0);
  });
}

for (const caption of ["", "A caption under it"])
  test(`EC-MED-56 a block drawn anew at the end of the page leaves the page where it is (${caption === "" ? "no caption" : "caption"})`, async ({
    page,
  }) => {
    await page.goto("/bare.html");
    await expect(page.locator(".ProseMirror")).toBeVisible();
    await page.evaluate((words) => {
      const canvas = document.createElement("canvas");
      canvas.width = 400;
      canvas.height = 300;
      canvas.getContext("2d")?.fillRect(0, 0, 400, 300);
      const attrs = { src: canvas.toDataURL(), naturalWidth: 400, aspectRatio: 4 / 3 };
      const content = words === "" ? [] : [{ type: "text", text: words }];
      const line = { type: "paragraph", content: [{ type: "text", text: "A line of the page" }] };
      Object.values(window.__satrain ?? {})[0]?.setContent({
        type: "doc",
        content: [...Array.from({ length: 40 }, () => line), { type: "image", attrs, content }],
      } as never);
    }, caption);
    const picture = figure(page).locator(".satrain-media__frame");
    await picture.scrollIntoViewIfNeeded();
    await picture.click();
    const center = page.getByRole("button", { name: "Center", exact: true });
    await expect(center).toBeVisible();
    const end = (): Promise<number> =>
      page.evaluate(async () => {
        scrollTo(0, 99_999);
        await new Promise((done) => setTimeout(done, 300));
        return scrollY;
      });
    const before = await end();
    await center.click();
    await expect(figure(page)).toHaveAttribute("data-align", "center");
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => scrollY)).toBeCloseTo(before, 0);
    expect(await end()).toBeCloseTo(before, 0);
  });
