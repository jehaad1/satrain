import { expect, type Locator, type Page } from "@playwright/test";

/** The document editor's own contenteditable surface (first section of the playground; never an island's child editor). */
export const docSurface = (page: Page): Locator =>
  page.locator(".pg-doc [contenteditable=true]:not(.satrain-island *)");

/** The small buttons above every demo page, in both languages of the page. */
const PICKS = {
  Language: /^(Language|اللغة)$/,
  Theme: /^(Theme|المظهر)$/,
  Preset: /^(Preset|نوع المحرر)$/,
};
/** What the menus call a choice, by its id. */
const CHOICES: Readonly<Record<string, RegExp>> = {
  light: /^(Light|فاتح)$/,
  dark: /^(Dark|داكن)$/,
  system: /^(Same as the device|حسب الجهاز)$/,
  en: /^English$/,
  ar: /^العربية$/,
  "en-XA": /^Ƥšéûðö$/,
  document: /^(Document|مستند)$/,
  blocks: /^(Blocks|كتل)$/,
  article: /^(Article|مقال)$/,
  comment: /^(Comment|تعليق)$/,
  mini: /^(Mini|صغير)$/,
  chat: /^(Chat|محادثة)$/,
  inline: /^(Inline|سطر)$/,
};

/** Pick a language, a theme or a preset the way a person does: a small button, then a row of its menu. */
export async function pick(page: Page, what: keyof typeof PICKS, id: string): Promise<void> {
  const button = page.locator(".pg-controls").getByRole("button", { name: PICKS[what] });
  if ((await button.getAttribute("value")) === id) return;
  await button.click();
  await page.getByRole("menuitemradio", { name: CHOICES[id] ?? id }).click();
  await expect(button).toHaveAttribute("value", id);
  await expect(page.getByRole("menuitemradio")).toHaveCount(0);
}

/** The playground with the text of a language: the menu changes the language in place, the address chooses the text. */
export async function openIn(page: Page, lang: string): Promise<void> {
  const button = page.locator(".pg-controls").getByRole("button", { name: PICKS.Language });
  if ((await button.getAttribute("value")) === lang) return;
  await pick(page, "Language", lang);
  await page.reload();
  await expect(docSurface(page)).toHaveAttribute("lang", lang);
}

export const bubble = (page: Page): Locator => page.locator(".satrain-bubble");

/** Establish a fixture caret without depending on platform-specific Home/End shortcuts. */
export async function caretAtEnd(block: Locator): Promise<void> {
  await caretAtEdge(block, false);
}

/** Establish a fixture at the logical start, including right-to-left blocks. */
export async function caretAtStart(block: Locator): Promise<void> {
  await caretAtEdge(block, true);
}

async function caretAtEdge(block: Locator, start: boolean): Promise<void> {
  await block.evaluate(async (el, atStart) => {
    // The browser tells the editor about a new selection a moment later (`selectionchange`): a key pressed before that
    // would act on the old caret, which no hand is quick enough to do.
    const surface = el.closest("[contenteditable=true]");
    if (surface instanceof HTMLElement && document.activeElement !== surface) {
      surface.focus();
      // For 20 ms after the focus the editor puts its own caret back over one the browser placed.
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    const told = new Promise<void>((resolve) => {
      document.addEventListener("selectionchange", () => resolve(), { once: true });
      setTimeout(resolve, 300); // the caret was already there: nothing to tell
    });
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(atStart);
    selection?.removeAllRanges();
    selection?.addRange(range);
    await told;
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }, start);
}

/** Viewport rect of the first line of the current DOM selection. */
export async function firstSelectionRect(
  page: Page,
): Promise<{ left: number; top: number; right: number; bottom: number }> {
  return page.evaluate(() => {
    const range = window.getSelection()?.getRangeAt(0);
    const r = range?.getClientRects()[0];
    if (!r) throw new Error("no selection rect");
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  });
}

export async function box(locator: Locator): Promise<{
  left: number;
  top: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}> {
  const b = await locator.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    };
  });
  return b;
}

/** The page has come to rest: Safari follows the caret smoothly, for a second or so. */
export async function scrolled(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (let last = Number.NaN, still = 0; still < 12; ) {
      await new Promise(requestAnimationFrame);
      still = scrollY === last ? still + 1 : 0;
      last = scrollY;
    }
  });
}

/** Wait for entry animations to finish (colors are blended while an overlay fades in). */
export async function settled(page: Page): Promise<void> {
  // Positioning sets data-ready and only then starts the entry animation. Capturing
  // animations before that asynchronous step observes an empty list and returns early.
  await expect(
    page.locator(
      [
        ".satrain-menu:not([data-ready])",
        ".satrain-popover:not([data-ready])",
        ".satrain-bubble:not([data-ready])",
        ".satrain-tooltip:not([data-ready])",
        ".satrain-handle:not([data-ready])",
      ].join(","),
    ),
  ).toHaveCount(0);
  // What has just closed fades as a picture of itself: gone before anything is measured.
  await expect(page.locator("[data-leaving]")).toHaveCount(0);
  // Time-based animations only: a scroll-linked one (the file name's fade) is a state and never "finishes".
  // A document lists only its own: an editor in a shadow root or in a frame has to be asked for separately.
  await Promise.all(
    page.frames().map((frame) =>
      frame
        .evaluate(() => {
          const roots: (Document | ShadowRoot)[] = [document];
          for (const root of roots)
            for (const el of root.querySelectorAll("*"))
              if (el.shadowRoot) roots.push(el.shadowRoot);
          return Promise.all(
            roots
              .flatMap((root) => root.getAnimations())
              .filter((a) => a.timeline?.constructor === DocumentTimeline)
              .filter((a) => a.effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY)
              .map((a) => a.finished.catch(() => undefined)),
          ).then(() => undefined);
        })
        .catch((error: unknown) => {
          if (frame === page.mainFrame()) throw error; // a frame may go away while it is asked
        }),
    ),
  );
}

/** Viewport rectangle of an element. */
export const rect = (
  el: Locator,
): Promise<{ left: number; right: number; top: number; bottom: number }> =>
  el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  });

/**
 * Pixels of `el` that differ from its corner, as `[x, y]` pairs relative to the element (what is drawn, not boxes).
 * `animations`: "allow" where what follows the scroll position counts; "disabled" puts that at its end.
 */
export async function ink(
  page: Page,
  el: Locator,
  animations: "allow" | "disabled" = "disabled",
): Promise<[number, number][]> {
  // By its rectangle: a block inside a callout is re-drawn by its node view while the element is waited for.
  const r = await rect(el);
  const png = (
    await page.screenshot({
      animations,
      scale: "css", // one pixel per CSS pixel, also where the screen has two (Safari's preset)
      clip: { x: r.left, y: r.top, width: r.right - r.left, height: r.bottom - r.top },
    })
  ).toString("base64");
  return page.evaluate(async (b64) => {
    const bitmap = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${b64}`)).blob(),
    );
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(bitmap, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, bitmap.width, bitmap.height);
    const at = (i: number): number => data[i] ?? 0;
    // The background is the color most pixels have (the corner may hold a border of the next block).
    const counts = new Map<number, number>();
    for (let i = 0; i < data.length; i += 4) {
      const key = (at(i) << 16) | (at(i + 1) << 8) | at(i + 2);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    const bg = [...counts.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? 0;
    const [br, bgc, bb] = [(bg >> 16) & 255, (bg >> 8) & 255, bg & 255];
    const out: [number, number][] = [];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        const diff = Math.abs(at(i) - br) + Math.abs(at(i + 1) - bgc) + Math.abs(at(i + 2) - bb);
        if (diff > 90) out.push([x, y]);
      }
    return out;
  }, png);
}

/**
 * Which way a drawn chevron or arrow points: its ink on the middle row (or column) sits at the tip. Only the middle of
 * the element counts (`inset` px in from each edge), since its edges can overlap the borders of the blocks around.
 */
export async function tipOf(
  page: Page,
  el: Locator,
  inset = 4,
): Promise<"left" | "right" | "up" | "down"> {
  const box = await rect(el);
  const pixels = (await ink(page, el)).filter(
    ([x, y]) =>
      x > inset &&
      y > inset &&
      x < box.right - box.left - inset &&
      y < box.bottom - box.top - inset,
  );
  const xs = pixels.map(([x]) => x);
  const ys = pixels.map(([, y]) => y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const midRow = pixels.filter(([, y]) => Math.abs(y - (y0 + y1) / 2) < 1.5).map(([x]) => x);
  const midCol = pixels.filter(([x]) => Math.abs(x - (x0 + x1) / 2) < 1.5).map(([, y]) => y);
  const avg = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;
  if (x1 - x0 < y1 - y0) return avg(midRow) > (x0 + x1) / 2 ? "right" : "left";
  return avg(midCol) > (y0 + y1) / 2 ? "down" : "up";
}
