import { expect, type Page, test } from "@playwright/test";
import { settled } from "./helpers.ts";

/**
 * EC-CSS (`docs/internals/platforms.md §8`): the editor must look the same under host stylesheets that reset everything.
 * Probes compare computed styles under each host with a clean page.
 */
const PROBES: Readonly<Record<string, readonly string[]>> = {
  ".satrain-root": ["fontFamily", "fontSize", "lineHeight", "color"],
  ".satrain-prose h1": ["fontSize", "fontWeight", "lineHeight"],
  ".satrain-prose h2": ["fontSize", "fontWeight", "marginTop"],
  ".satrain-prose p": ["marginTop", "fontSize"],
  ".satrain-prose ul": ["listStyleType", "paddingInlineStart"],
  ".satrain-prose ol": ["listStyleType", "paddingInlineStart"],
  ".satrain-prose blockquote": ["borderInlineStartWidth", "paddingInlineStart"],
  ".satrain-prose pre": ["fontFamily", "paddingTop", "backgroundColor"],
  ".satrain-prose p code": ["fontFamily", "backgroundColor", "paddingInlineStart"],
  ".satrain-prose a": ["color", "textDecorationLine"],
  ".satrain-prose strong": ["fontWeight"],
  ".satrain-prose em": ["fontStyle"],
  ".satrain-prose u": ["textDecorationLine"],
  ".satrain-prose s": ["textDecorationLine"],
  ".satrain-prose hr": ["borderTopWidth", "borderTopStyle"],
  ".satrain-prose td": ["borderTopWidth", "paddingTop", "borderCollapse"],
  ".satrain-prose th": ["fontWeight", "backgroundColor"],
  ".satrain-toolbar": ["paddingTop", "display", "backgroundColor"],
  ".satrain-toolbar button": [
    "paddingTop",
    "borderTopLeftRadius",
    "minWidth",
    "minHeight",
    "cursor",
  ],
};

type Snapshot = Record<string, Record<string, string>>;

async function load(page: Page, query: string): Promise<Snapshot> {
  await page.goto(`/hostcss.html${query}`);
  await expect(page.locator(".satrain-prose h1")).toBeVisible();
  await page.evaluate(() => window.__ready);
  // Time-based animations only: a scroll-linked one (the file name's fade) is a state and never "finishes".
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.timeline === document.timeline)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
  const out: Snapshot = {};
  for (const [selector, props] of Object.entries(PROBES)) {
    const target = page.locator(selector).first();
    out[selector] =
      (await target.count()) === 0
        ? { missing: "true" }
        : await target.evaluate((el, names) => {
            const cs = getComputedStyle(el) as unknown as Record<string, string>;
            return Object.fromEntries(names.map((n) => [n, String(cs[n])]));
          }, props);
  }
  return out;
}

function diff(a: Snapshot, b: Snapshot): string[] {
  const out: string[] = [];
  for (const [selector, props] of Object.entries(a)) {
    for (const [prop, value] of Object.entries(props)) {
      const other = b[selector]?.[prop];
      if (other !== value) out.push(`${selector} ${prop}: ${value} → ${other}`);
    }
  }
  return out;
}

/** Where everything in the editor is, from its own corner. */
async function boxes(page: Page): Promise<string[]> {
  // The buttons that arrive later stand in for themselves until then.
  await expect(page.locator(".satrain-toolbar span.satrain-btn")).toHaveCount(0);
  return page
    .locator(".satrain-root")
    .first()
    .evaluate((root) => {
      const from = root.getBoundingClientRect();
      const all = [root, ...root.querySelectorAll("*")];
      const shown = all.filter((el) => el.getClientRects().length > 0);
      return shown.map((el) => {
        const r = el.getBoundingClientRect();
        const name = `${el.tagName.toLowerCase()}.${el.getAttribute("class") ?? ""}`;
        return `${name} ${[r.x - from.x, r.y - from.y, r.width, r.height].map(Math.round).join(" ")}`;
      });
    });
}

/** Everything the browser worked out for every element of the page, in short. */
async function looks(page: Page, url: string): Promise<string[]> {
  await page.goto(url);
  await expect(page.locator(".satrain-prose[contenteditable=true]")).toBeVisible();
  await expect(page.locator(".satrain-prose img").first()).toBeVisible();
  // Parts that arrive when the page is idle (hints, the reader's announcements) are part of the picture too.
  await page.waitForLoadState("networkidle");
  await settled(page);
  return page
    .locator(".satrain-root")
    .first()
    .evaluate((root) =>
      [root, ...root.querySelectorAll("*")]
        .filter((el) => el.getClientRects().length > 0)
        .map((el) => {
          const style = getComputedStyle(el);
          const all = [...style].map((name) => `${name}: ${style.getPropertyValue(name)}`);
          return `${el.tagName.toLowerCase()}.${el.getAttribute("class") ?? ""} { ${all.join("; ")} }`;
        }),
    );
}

test.describe("EC-CSS host stylesheets", () => {
  let clean: Snapshot;
  test.beforeAll(async ({ browser, baseURL }) => {
    const page = await browser.newPage(baseURL ? { baseURL } : {});
    clean = await load(page, "?host=none");
    await page.close();
  });

  test("EC-CSS-01 baseline probes all exist", () => {
    for (const [selector, props] of Object.entries(clean)) {
      expect(props["missing"], selector).toBeUndefined();
    }
  });

  test("EC-CSS-02 a layered preflight (Tailwind v4 style, @layer base) cannot touch the editor", async ({
    page,
  }) => {
    expect(diff(clean, await load(page, "?host=layered"))).toEqual([]);
  });

  test("EC-CSS-03 the layered build survives an unlayered preflight (Tailwind v3 / normalize)", async ({
    page,
  }) => {
    expect(diff(clean, await load(page, "?host=flat"))).toEqual([]);
  });

  for (const css of ["", "&css=flat"]) {
    test(`EC-CSS-06 the styles of a new app (rules on plain elements) do not move a thing ${css}`, async ({
      page,
    }) => {
      await load(page, `?host=none${css}`);
      const before = await boxes(page);
      expect(before.length).toBeGreaterThan(60);
      expect(diff(clean, await load(page, `?host=starter${css}`))).toEqual([]);
      expect(await boxes(page)).toEqual(before);
      const button = page.locator(".satrain-toolbar button").first();
      await button.hover();
      const edge = await button.evaluate((el) => getComputedStyle(el).borderTopColor);
      expect(edge).not.toBe("rgb(100, 108, 255)");
    });
  }

  for (const look of ["full", "full&ar&dark"]) {
    test(`EC-CSS-08 the sheet without layers gives every element the same look (${look})`, async ({
      page,
    }) => {
      const layered = await looks(page, `/bare.html?${look}`);
      expect(layered.length).toBeGreaterThan(80);
      expect(await looks(page, `/bare.html?${look}&css=flat`)).toEqual(layered);
    });
  }

  test("EC-CSS-07 a class of the page still wins over the editor's own look", async ({ page }) => {
    await load(page, "?host=starter");
    await page.addStyleTag({
      content: ".mine { letter-spacing: 3px } .satrain-prose h1 { letter-spacing: 5px }",
    });
    const root = page.locator(".satrain-root").first();
    await root.evaluate((el) => el.classList.add("mine"));
    await expect(root).toHaveCSS("letter-spacing", "3px");
    const title = page.locator(".satrain-prose h1").first();
    await expect(title).toHaveCSS("letter-spacing", "5px");
    // Also with the pointer on it: nothing may change its size because someone points at it.
    await page.addStyleTag({
      content: ".satrain-prose h1 { font-size: 50px; color: rgb(1, 2, 3) }",
    });
    await title.hover();
    expect(await title.evaluate((el) => el.matches(":hover"))).toBe(true);
    await expect(title).toHaveCSS("letter-spacing", "5px");
    await expect(title).toHaveCSS("font-size", "50px");
    await expect(title).toHaveCSS("color", "rgb(1, 2, 3)");
  });

  test("EC-CSS-06 a link keeps the editor's look when the page has a rule for every a:hover", async ({
    page,
  }) => {
    await load(page, "?host=none");
    const link = page.locator(".satrain-prose a").first();
    const look = () =>
      link.evaluate((el) => {
        const s = getComputedStyle(el);
        return [s.color, s.backgroundColor, s.textDecorationLine, s.fontSize];
      });
    await link.hover();
    const own = await look();
    await page.addStyleTag({
      content:
        "a:hover { color: rgb(1, 2, 3); background: rgb(4, 5, 6); text-decoration: line-through }",
    });
    expect(await link.evaluate((el) => el.matches(":hover"))).toBe(true);
    expect(await look()).toEqual(own);
  });

  test("EC-CSS-04 the flat build survives an unlayered preflight when imported after it", async ({
    page,
  }) => {
    const flatClean = await load(page, "?host=none&css=flat");
    expect(diff(clean, flatClean)).toEqual([]);
    const flat = await boxes(page);
    await load(page, "?host=none");
    expect(flat).toEqual(await boxes(page));
    expect(diff(flatClean, await load(page, "?host=flat&css=flat"))).toEqual([]);
  });

  test("EC-CSS-05 the flat build survives a reset-everything stylesheet", async ({ page }) => {
    const flatClean = await load(page, "?host=none&css=flat");
    expect(diff(flatClean, await load(page, "?host=meyer&css=flat"))).toEqual([]);
  });
});
