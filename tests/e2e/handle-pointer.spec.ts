import { expect, type Page, test } from "@playwright/test";
import { docSurface } from "./helpers.ts";

/** The block handle belongs to the block under the pointer: at rest, after any change of the page, and when pressed. */

const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const NAMES = Array.from({ length: 40 }, (_, i) => `line ${i + 1}`);

async function open(page: Page, reducedMotion: "reduce" | "no-preference" = "reduce") {
  await page.setViewportSize({ width: 1100, height: 700 });
  await page.emulateMedia({ reducedMotion });
  await page.goto("/");
  await expect(docSurface(page)).toBeVisible();
  await page.evaluate(
    (content) => window.__satrain?.["doc"]?.setContent({ type: "doc", content } as never),
    NAMES.map(p),
  );
}

const line = (page: Page, text: string) =>
  docSurface(page)
    .locator("p")
    .filter({ hasText: new RegExp(`^${text}$`) });

async function onto(page: Page, text: string): Promise<{ x: number; y: number }> {
  const box = await line(page, text).boundingBox();
  if (!box) throw new Error(`no ${text}`);
  const at = { x: Math.round(box.x + 24), y: Math.round(box.y + box.height / 2) };
  await page.mouse.move(at.x - 4, at.y);
  await page.mouse.move(at.x, at.y);
  return at;
}

/** The line at a height, and the line the handle stands beside (`null`: no handle). */
const seen = (page: Page, y: number) =>
  page.evaluate((height) => {
    const dom = window.__satrain?.["doc"]?.tiptap.view.dom;
    const at = (h: number) =>
      [...(dom?.children ?? [])].find((el) => {
        const r = el.getBoundingClientRect();
        return h >= r.top && h < r.bottom;
      })?.textContent ?? null;
    const grip = dom?.ownerDocument.querySelector(".satrain-handle[data-ready] .satrain-grip");
    const r = grip?.getBoundingClientRect();
    return { pointer: at(height), handle: r ? at(r.top + r.height / 2) : null };
  }, y);

async function belongs(page: Page, y: number): Promise<void> {
  await expect
    .poll(async () => {
      const { pointer, handle } = await seen(page, y);
      return pointer !== null && pointer === handle;
    })
    .toBe(true);
}

const insertAbove = (page: Page, text: string) =>
  page.evaluate((words) => {
    const { state, view } = window.__satrain?.["doc"]?.tiptap ?? {};
    const node = state?.schema.nodes["paragraph"]?.create(null, state.schema.text(words));
    if (state && node) view?.dispatch(state.tr.insert(0, node));
  }, text);

test("EC-HND-09 a page that scrolls right after the pointer came to rest: the handle comes up all the same", async ({
  page,
}) => {
  await open(page);
  const { y } = await onto(page, "line 6");
  await page.evaluate(() => window.scrollBy(0, 70));
  await belongs(page, y);
  await page.evaluate(() => window.scrollBy(0, 110));
  await belongs(page, y);
});

test("EC-HND-09 what comes in above a resting pointer: the handle goes to the line that is under it now", async ({
  page,
}) => {
  await open(page);
  const { y } = await onto(page, "line 6");
  await belongs(page, y);
  await insertAbove(page, "new from somebody else");
  await expect.poll(async () => (await seen(page, y)).handle).toBe("line 5");
  // Something of the page around the editor that arrives late (a banner, a font) says nothing to the editor.
  await page.evaluate(() => {
    const banner = document.createElement("div");
    banner.style.height = "76px";
    document.body.prepend(banner);
  });
  await belongs(page, y);
});

for (const motion of ["reduce", "no-preference"] as const)
  test(`EC-HND-10 after a drop the handle is where the pointer is, not where the drag began (${motion})`, async ({
    page,
  }) => {
    await open(page, motion);
    await onto(page, "line 2");
    const grip = page.locator(".satrain-handle[data-ready] .satrain-grip");
    const g = await grip.boundingBox();
    if (!g) throw new Error("no grip");
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.x + 40, g.y + 60, { steps: 4 });
    const to = await line(page, "line 9").boundingBox();
    if (!to) throw new Error("no line");
    const y = Math.round(to.y + to.height - 4);
    await page.mouse.move(to.x + 40, y, { steps: 6 });
    await page.waitForTimeout(100);
    // Every line that gets the handle from the moment of the drop on.
    await docSurface(page).evaluate((dom) => {
      const had = new Set<number>();
      Object.assign(window, { __had: had });
      const look = () => {
        const r = dom.ownerDocument
          .querySelector(".satrain-handle[data-ready] .satrain-grip")
          ?.getBoundingClientRect();
        if (r?.width) had.add(Math.round(r.top));
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.mouse.up();
    await belongs(page, y);
    await page.waitForTimeout(400);
    await belongs(page, y);
    const had = await page.evaluate(() => [...((window as never)["__had"] as Set<number>)]);
    for (const top of had) expect(Math.abs(top + 14 - y)).toBeLessThan(40);
  });

test("EC-HND-09 lines that slide away under a resting pointer do not take the handle along", async ({
  page,
}) => {
  await open(page, "no-preference");
  const { y } = await onto(page, "line 6");
  await belongs(page, y);
  await page.waitForTimeout(200);
  const tops = await docSurface(page).evaluate(async (dom) => {
    const { state, view } = window.__satrain?.["doc"]?.tiptap ?? {};
    const node = state?.schema.nodes["paragraph"]?.create(null, state.schema.text("new"));
    const seenAt: number[] = [];
    const look = () => {
      const grip = dom.ownerDocument.querySelector(".satrain-handle[data-ready] .satrain-grip");
      if (grip) seenAt.push(Math.round(grip.getBoundingClientRect().top));
    };
    look();
    if (state && node) view?.dispatch(state.tr.insert(0, node));
    for (let i = 0; i < 40; i++) {
      await new Promise((done) => requestAnimationFrame(done));
      look();
    }
    return seenAt;
  });
  expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(4);
  await expect.poll(async () => (await seen(page, y)).handle).toBe("line 5");
});

test("EC-HND-11 a press takes the block that is beside the pointer at that moment, whatever the handle was put up for", async ({
  page,
}) => {
  await open(page);
  await onto(page, "line 6");
  const grip = page.locator(".satrain-handle[data-ready] .satrain-grip");
  const g = await grip.boundingBox();
  if (!g) throw new Error("no grip");
  const at = { x: g.x + g.width / 2, y: g.y + g.height / 2 };
  await page.mouse.move(at.x, at.y);
  // The change and the press come in the same moment: nothing had the time to move the handle.
  const taken = await grip.evaluate((el, { x, y }) => {
    const editor = window.__satrain?.["doc"];
    const { state, view } = editor?.tiptap ?? {};
    const node = state?.schema.nodes["paragraph"]?.create(null, state.schema.text("new"));
    if (state && node) view?.dispatch(state.tr.insert(0, node));
    const init = {
      bubbles: true,
      cancelable: true,
      button: 0,
      pointerId: 1,
      pointerType: "mouse",
      clientX: x,
      clientY: y,
    };
    el.dispatchEvent(new PointerEvent("pointerdown", { ...init, buttons: 1 }));
    window.dispatchEvent(new PointerEvent("pointerup", init));
    const { from, to } = editor?.tiptap.state.selection ?? { from: 0, to: 0 };
    return editor?.tiptap.state.doc.textBetween(from, to);
  }, at);
  expect(taken).toBe("line 5");
});

test("EC-A11-06 with reduced motion a line is where it belongs at once, never first where it was", async ({
  page,
}) => {
  await open(page);
  const tops = await docSurface(page).evaluate(async (dom) => {
    const probe = dom.ownerDocument.createElement("div");
    probe.style.marginTop = "38px";
    probe.textContent = "a line";
    dom.closest(".satrain-root")?.append(probe);
    const top = () => Math.round(probe.getBoundingClientRect().top);
    const before = top();
    probe.style.marginTop = "0px"; // a heading that becomes the first line of the page
    const atOnce = top();
    for (let i = 0; i < 4; i++) await new Promise((done) => requestAnimationFrame(done));
    return { before, atOnce, atRest: top() };
  });
  expect(tops.atRest).toBeLessThan(tops.before);
  expect(tops.atOnce).toBe(tops.atRest);
});

for (const path of ["/", "/shadow.html?toolbar", "/element.html"])
  test(`EC-HND-12 after typing, the smallest single move brings the handle (${path})`, async ({
    page,
  }) => {
    await page.goto(path);
    const text = page.locator(".satrain-prose[contenteditable=true]").first();
    const first = text.locator("> p").first();
    await first.click();
    await page.keyboard.type("words");
    const handle = page.locator(".satrain-handle[data-ready] .satrain-grip");
    await expect(handle).toHaveCount(0);
    const box = await first.boundingBox();
    if (!box) throw new Error("no line");
    // A flick: one event, no matter how far. Here one pixel from where it was pressed.
    await page.mouse.move(box.x + box.width / 2 + 1, box.y + box.height / 2);
    await expect(handle).toHaveCount(1);
  });
