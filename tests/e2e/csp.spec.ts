import { expect, type Page } from "@playwright/test";
import { docSurface } from "./helpers.ts";
import { test } from "./test.ts";

/**
 * EC-SEC-07 · strict-CSP hosts. The page is served with `style-src-attr 'none'` in REPORT-ONLY mode, so every inline
 * `style` attribute a script writes (setAttribute / cssText / a serializer) raises a `securitypolicyviolation` event
 * we can read, without breaking the page. CSSOM writes (`el.style.x = …`) are allowed by that policy and do not count.
 */
async function strict(page: Page, how: "report" | "enforce" = "report"): Promise<void> {
  await page.addInitScript(() => {
    const store: string[] = [];
    (window as unknown as { __csp: string[] }).__csp = store;
    document.addEventListener("securitypolicyviolation", (e) => {
      if (e.violatedDirective.startsWith("style-src-attr"))
        store.push((e.target as Element | null)?.tagName ?? "?");
    });
  });
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const res = await route.fetch();
    await route.fulfill({
      response: res,
      headers: {
        ...res.headers(),
        [`content-security-policy${how === "report" ? "-report-only" : ""}`]:
          "style-src-attr 'none'",
      },
    });
  });
}
const drain = (page: Page): Promise<string[]> =>
  page.evaluate(async () => {
    // A report is an event of its own: Safari sends it some time after the write.
    await new Promise((done) => setTimeout(done, 100));
    const store = (window as unknown as { __csp: string[] }).__csp;
    return store.splice(0);
  });

test("EC-SEC-07 the detector works: an inline style attribute written by a script is reported", async ({
  page,
}) => {
  await strict(page);
  await page.goto("/");
  await expect(docSurface(page)).toBeVisible();
  await drain(page);
  await page.evaluate(() => document.body.setAttribute("style", "color:red"));
  expect(await drain(page)).toEqual(["BODY"]);
});

test("EC-SEC-07 typing, formatting, menus, popovers and the palette write no inline style attribute", async ({
  page,
}) => {
  await strict(page);
  await page.goto("/");
  const surface = docSurface(page);
  await expect(surface).toBeVisible();
  await surface.locator("p").first().click();
  await page.keyboard.type("hello world");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("ControlOrMeta+b");
  await expect(page.locator(".satrain-bubble")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+k"); // link popover
  await page.keyboard.press("Escape");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  await expect(page.getByRole("listbox").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await page.keyboard.press("ControlOrMeta+Alt+k"); // command palette
  await page.keyboard.press("Escape");
  expect(await drain(page)).toEqual([]);
});

const EQUATIONS = {
  type: "doc",
  content: [
    "\\begin{cases}a & b \\\\ c & d \\\\ g & h\\end{cases}",
    "\\begin{aligned}a &= b \\\\ &= c\\end{aligned}",
    "\\boxed{x} \\textbf{and} \\textit{y}",
  ].map((latex) => ({ type: "mathBlock", attrs: { latex } })),
};

for (const where of ["written", "saved"])
  test(`EC-SEC-07 equations keep their room under a strict policy, before and after they are drawn: ${where}`, async ({
    page,
  }) => {
    let go = (): void => undefined;
    const held = new Promise<void>((done) => {
      go = done;
    });
    await strict(page, "enforce");
    await page.route(/features\/math\/late/, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto(where === "saved" ? "/hosts.html?in=saved&only=saved" : "/");
    await page.waitForFunction(() => window.__saved ?? window.__satrain?.["doc"]?.isMounted);
    await drain(page);
    await page.evaluate((json) => {
      if (window.__saved) window.__saved(json);
      else window.__satrain?.["doc"]?.setContent(json);
    }, EQUATIONS);
    const surface = where === "saved" ? page.locator("#saved") : docSurface(page);
    const cases = surface.locator("div.satrain-math").first();
    await expect(cases).toHaveAttribute("data-waiting");
    const height = (): Promise<number> => cases.evaluate((el) => el.getBoundingClientRect().height);
    const before = await height();
    expect(before).toBeGreaterThan(80); // three rows
    go();
    await expect(surface.locator("[data-drawn]")).toHaveCount(3);
    expect(Math.abs((await height()) - before)).toBeLessThan(5);
    expect(await drain(page)).toEqual([]);
  });

/** Two sized columns, one that is not, and a cell in the middle: everything a table says in inline styles. */
const TABLE = {
  type: "doc",
  content: [
    {
      type: "table",
      content: [
        {
          type: "tableRow",
          content: [{ colwidth: [240] }, { colwidth: [120], align: "center" }, {}].map((attrs) => ({
            type: "tableCell",
            attrs,
            content: [{ type: "paragraph", content: [{ type: "text", text: "word" }] }],
          })),
        },
      ],
    },
  ],
};
const shape = (page: Page, root: string): Promise<{ widths: number[]; align: string }> =>
  page.locator(`${root} table`).evaluate((table) => {
    const cells = [...table.querySelectorAll("td")];
    return {
      widths: cells.slice(0, 2).map((td) => Math.round(td.getBoundingClientRect().width)),
      align: getComputedStyle(cells[1] as Element).textAlign, // as-ok: three cells
    };
  });

test("EC-SEC-07 a table in the editor keeps its widths and alignment under a strict policy, also after a change", async ({
  page,
}) => {
  await strict(page, "enforce");
  await page.goto("/?table");
  await expect(docSurface(page).locator("table").first()).toBeVisible();
  await page.evaluate((json) => window.__satrain?.["doc"]?.setContent(json), TABLE);
  await page.locator(".pg-doc td").first().click();
  await expect.poll(() => shape(page, ".pg-doc")).toEqual({ widths: [240, 120], align: "center" });
  await page.evaluate(() => {
    const editor = window.__satrain?.["doc"];
    editor?.commands["setColumnWidth"]?.({ cellPos: 2, width: 300 });
  });
  await expect.poll(async () => (await shape(page, ".pg-doc")).widths[0]).toBe(300);
  expect(await drain(page)).toEqual([]);
});

test("EC-SEC-07 a saved table is the documented exception: its widths and alignment are attributes of the HTML", async ({
  page,
}) => {
  await strict(page);
  await page.goto("/hosts.html?in=saved&only=saved");
  await page.waitForFunction(() => window.__saved);
  await drain(page);
  await page.evaluate((json) => window.__saved?.(json), TABLE);
  await expect(page.locator("#saved td")).toHaveCount(3);
  const violations = new Set(await drain(page));
  expect(violations.size).toBeGreaterThan(0);
  for (const tag of violations) expect(["TABLE", "COL", "TD", "TH"]).toContain(tag);
});
