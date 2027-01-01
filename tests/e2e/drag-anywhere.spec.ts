import { devices, expect, type Page, test } from "@playwright/test";
import { docSurface, openIn, settled } from "./helpers.ts";

/**
 * Any block goes into any gap (docs/internals/edge-cases.md EC-DND-21, EC-DND-22): the line shows where, the drop does it, and one undo
 * takes it back. Each case reads as `what` dragged `below`/`above` a line of the page, and the page it should give.
 */
type Json = Record<string, unknown>;
const p = (text: string): Json => ({ type: "paragraph", content: [{ type: "text", text }] });
const wrap = (type: string, ...content: Json[]): Json => ({ type, content });
const task = (checked: boolean, text: string, ...more: Json[]): Json => ({
  type: "taskItem",
  attrs: { checked },
  content: [p(text), ...more],
});
const li = (text: string, ...more: Json[]): Json => wrap("listItem", p(text), ...more);
const cell = (text: string): Json => wrap("tableCell", p(text));
const toggle = (title: string, ...body: Json[]): Json =>
  wrap(
    "toggle",
    { type: "toggleSummary", content: [{ type: "text", text: title }] },
    {
      type: "toggleContent",
      content: body,
    },
  );

const KINDS: Record<string, { block: Json; is: string }> = {
  "a table": {
    block: wrap("table", wrap("tableRow", cell("MOVE"), cell("x"))),
    is: "table(MOVE x)",
  },
  "a paragraph": { block: p("MOVE"), is: "MOVE" },
  "a heading": {
    block: { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "MOVE" }] },
    is: "heading(MOVE)",
  },
  "a code block": {
    block: { type: "codeBlock", content: [{ type: "text", text: "MOVE" }] },
    is: "codeBlock(MOVE)",
  },
  "a quote": { block: wrap("blockquote", p("MOVE")), is: "blockquote(MOVE)" },
  "a callout": { block: wrap("callout", p("MOVE")), is: "callout(MOVE)" },
  "a toggle": { block: toggle("MOVE", p("in")), is: "toggle(MOVE in)" },
};

/** The page as short text: paragraphs are their words, everything else is `type(children)`. */
const outline = (page: Page): Promise<string> =>
  page.evaluate(() => {
    type N = {
      type: { name: string };
      attrs: Record<string, unknown>;
      isText: boolean;
      text?: string;
      forEach(f: (n: N) => void): void;
    };
    const short: Record<string, string> = {
      taskList: "tasks",
      bulletList: "bullets",
      orderedList: "numbers",
    };
    const plain = new Set(["paragraph", "tableRow", "tableCell", "toggleSummary", "toggleContent"]);
    const show = (n: N): string => {
      if (n.isText) return n.text ?? "";
      const kids: string[] = [];
      n.forEach((c) => void kids.push(show(c)));
      const inner = kids.join(" ");
      const name = n.type.name;
      if (plain.has(name)) return inner;
      if (name === "taskItem") return `[${n.attrs["checked"] ? "x" : " "} ${inner}]`;
      if (name === "listItem") return `[${inner}]`;
      const start = name === "orderedList" && n.attrs["start"] !== 1 ? `@${n.attrs["start"]}` : "";
      return `${short[name] ?? name}${start}(${inner})`;
    };
    const out: string[] = [];
    const doc = window.__satrain?.["doc"]?.tiptap.state.doc as unknown as N | undefined;
    doc?.forEach((n) => void out.push(show(n)));
    return out.join(" / ");
  });

async function open(
  page: Page,
  content: Json[],
  open: readonly string[] = [],
  reducedMotion: "reduce" | "no-preference" = "reduce",
  locale: "en" | "ar" = "en",
): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.emulateMedia({ reducedMotion });
  await page.goto("/");
  if (locale !== "en") await openIn(page, locale);
  await expect(docSurface(page)).toBeVisible();
  await page.evaluate(
    ([json, titles]) => {
      const editor = window.__satrain?.["doc"];
      editor?.setContent(json as never);
      editor?.tiptap.state.doc.descendants((n, pos) => {
        if (n.type.name === "toggleSummary" && titles.includes(n.textContent))
          editor.commands.toggleOpen?.(pos + 1);
      });
    },
    [{ type: "doc", content }, open] as const,
  );
  await page.evaluate(() => document.fonts.ready);
}

const line = (page: Page, text: string) =>
  docSurface(page)
    .locator("p, h2, pre, .satrain-toggle__summary")
    .filter({ hasText: new RegExp(`^${text}$`) })
    .first();

async function grab(page: Page, text: string): Promise<void> {
  const box = await line(page, text).boundingBox();
  if (!box) throw new Error(`no line ${text}`);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(200);
  await page.mouse.move(box.x + 10, box.y + box.height / 2);
  await page.mouse.move(box.x + 12, box.y + box.height / 2);
  const grip = page.locator(".satrain-handle[data-ready] .satrain-grip");
  // The handle of the line meant, not the one still there from the block before (a busy computer takes it away late).
  await expect
    .poll(async () => {
      const g = await grip.boundingBox();
      return g !== null && g.y < box.y + box.height && g.y + g.height > box.y;
    })
    .toBe(true);
  await page.waitForTimeout(60);
  const g = await grip.boundingBox();
  if (!g) throw new Error("no grip");
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + 10, g.y + 24, { steps: 3 });
}

interface Aim {
  readonly side: "above" | "below";
  readonly of: string;
  /** From the start of that line's text; negative: before it. */
  readonly x?: number;
  /** Then this far sideways, held on the line. */
  readonly push?: number;
}

async function aim(page: Page, { side, of, x = 30, push }: Aim): Promise<void> {
  const box = await line(page, of).boundingBox();
  if (!box) throw new Error(`no line ${of}`);
  const y = side === "above" ? box.y + 3 : box.y + box.height - 3;
  await page.mouse.move(box.x + x, y, { steps: 8 });
  await page.waitForTimeout(160);
  if (push) await page.mouse.move(box.x + x + push, y, { steps: 8 });
  await page.evaluate(
    () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
}

async function undo(page: Page): Promise<void> {
  await page.keyboard.press("ControlOrMeta+z");
}

const TASKS = wrap(
  "taskList",
  task(true, "one"),
  task(false, "two", wrap("taskList", task(false, "two a"), task(true, "two b"))),
  task(true, "three"),
);

const TWO = wrap("taskList", task(true, "one"), task(false, "two"));
const BETWEEN = "tasks([x one]) / table(MOVE x) / tasks([  two]) / end";
const APART = "table(MOVE x) / tasks([x one] [  two]) / end";
const TAKEN_OUT = "tasks([x one] [  two]) / end / table(MOVE x)";
const OWNERS_CASE = [KINDS["a table"]?.block ?? p("MOVE"), TWO, p("end")];

/** Undone, and done again. */
async function backAndForth(page: Page): Promise<void> {
  await undo(page);
  await expect.poll(() => outline(page)).toBe(APART);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(() => outline(page)).toBe(BETWEEN);
}

test("EC-DND-21 a table goes between two tasks and out again: by mouse", async ({ page }) => {
  await open(page, OWNERS_CASE);
  await grab(page, "MOVE");
  await aim(page, { side: "below", of: "one" });
  await page.mouse.up();
  expect(await outline(page)).toBe(BETWEEN);
  await backAndForth(page);
  await grab(page, "MOVE");
  await aim(page, { side: "below", of: "end" });
  await page.mouse.up();
  expect(await outline(page)).toBe(TAKEN_OUT);
});

test("EC-DND-21 a table goes between two tasks and out again: with keys", async ({ page }) => {
  await open(page, OWNERS_CASE);
  await line(page, "MOVE").click();
  await page.keyboard.press("ControlOrMeta+Shift+ArrowDown");
  await expect.poll(() => outline(page)).toBe(BETWEEN);
  await backAndForth(page);
  await page.keyboard.press("ControlOrMeta+Shift+ArrowDown");
  await expect.poll(() => outline(page)).toBe("tasks([x one] [  two]) / table(MOVE x) / end");
  await page.keyboard.press("ControlOrMeta+Shift+ArrowDown");
  await expect.poll(() => outline(page)).toBe(TAKEN_OUT);
});

test.describe("by finger", () => {
  const { defaultBrowserType: _none, ...pixel } = devices["Pixel 7"];
  test.use(pixel);
  test("EC-DND-21 a table goes between two tasks and out again: by finger", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "touch input is sent through Chromium's protocol");
    await page.goto("/mobile.html");
    const editor = page.locator(".satrain-prose[contenteditable=true]").first();
    await expect(editor).toBeVisible();
    await page.evaluate(
      (content) => window.__satrain?.["doc"]?.setContent({ type: "doc", content } as never),
      OWNERS_CASE,
    );
    const at = (text: string) => editor.locator("p").filter({ hasText: new RegExp(`^${text}$`) });
    const grip = page.locator(".satrain-mobile-toolbar .satrain-grip");
    /** One finger from the grip in the bar to the lower edge of a line. */
    const carry = async (below: string): Promise<void> => {
      await settled(page); // lines slide to their new place after a move
      const from = await grip.boundingBox();
      const to = await at(below).boundingBox();
      if (!from || !to) throw new Error("no grip or line");
      const cdp = await page.context().newCDPSession(page);
      const send = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
        cdp.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: type === "touchEnd" ? [] : [{ x, y }],
        });
      const [x0, y0] = [from.x + from.width / 2, from.y + from.height / 2];
      const [x1, y1] = [to.x + 30, to.y + to.height - 3];
      await send("touchStart", x0, y0);
      for (let i = 1; i <= 16; i++) {
        await send("touchMove", x0 + ((x1 - x0) * i) / 16, y0 + ((y1 - y0) * i) / 16);
        await page.waitForTimeout(16);
      }
      await expect(page.locator(".satrain-drop-indicator")).toBeVisible();
      await send("touchEnd");
    };
    await at("MOVE").tap();
    await expect(grip).toBeVisible();
    await settled(page);
    await carry("one");
    await expect.poll(() => outline(page)).toBe(BETWEEN);
    await undo(page);
    await expect.poll(() => outline(page)).toBe(APART);
    await page.keyboard.press("ControlOrMeta+Shift+z");
    await expect.poll(() => outline(page)).toBe(BETWEEN);
    await settled(page); // the blocks glide to their new places
    await carry("end");
    await expect.poll(() => outline(page)).toBe(TAKEN_OUT);
  });
});

for (const [name, { block, is }] of Object.entries(KINDS)) {
  test(`EC-DND-21 ${name} drops between two tasks and between two sub-tasks`, async ({ page }) => {
    await open(page, [block, TASKS, p("end")]);
    const before = await outline(page);
    await grab(page, "MOVE");
    await aim(page, { side: "below", of: "one" });
    await expect(page.locator(".satrain-drop-indicator")).toBeVisible();
    await page.mouse.up();
    expect(await outline(page)).toBe(
      `tasks([x one]) / ${is} / tasks([  two tasks([  two a] [x two b])] [x three]) / end`,
    );
    await undo(page);
    expect(await outline(page)).toBe(before);

    await grab(page, "MOVE");
    await aim(page, { side: "below", of: "two a" });
    await page.mouse.up();
    expect(await outline(page)).toBe(
      `tasks([x one] [  two tasks([  two a]) ${is} tasks([x two b])] [x three]) / end`,
    );
    await undo(page);
    expect(await outline(page)).toBe(before);
  });
}

test("EC-DND-21 taking the block out again gives the one list back", async ({ page }) => {
  await open(page, [
    wrap("taskList", task(true, "one")),
    p("MOVE"),
    wrap("taskList", task(false, "two")),
    p("end"),
  ]);
  await grab(page, "MOVE");
  await aim(page, { side: "below", of: "end" });
  await page.mouse.up();
  expect(await outline(page)).toBe("tasks([x one] [  two]) / end / MOVE");
});

test("EC-DND-21 numbers go on after a block between two of them", async ({ page }) => {
  await open(page, [p("MOVE"), wrap("orderedList", li("a"), li("b"), li("c"))]);
  await grab(page, "MOVE");
  await aim(page, { side: "below", of: "b" });
  await page.mouse.up();
  expect(await outline(page)).toBe("numbers([a] [b]) / MOVE / numbers@3([c])");
});

const PAGE = [
  p("MOVE"),
  TASKS,
  wrap("blockquote", p("quote 1"), p("quote 2")),
  wrap("callout", p("note 1"), p("note 2")),
  toggle("open", p("inside 1"), p("inside 2")),
  toggle("shut", p("hidden")),
  wrap("columns", wrap("column", p("left 1"), p("left 2")), wrap("column", p("right"))),
  p("end"),
];
const REST = {
  tasks: "tasks([x one] [  two tasks([  two a] [x two b])] [x three])",
  quote: "blockquote(quote 1 quote 2)",
  note: "callout(note 1 note 2)",
  open: "toggle(open inside 1 inside 2)",
  shut: "toggle(shut hidden)",
  columns: "columns(column(left 1 left 2) column(right))",
};
const page_ = (over: Partial<typeof REST>, extra = ""): string =>
  [...Object.values({ ...REST, ...over }), `end${extra}`].join(" / ");

const GAPS: readonly [string, Aim, string][] = [
  [
    "into a quote",
    { side: "below", of: "quote 1" },
    page_({ quote: "blockquote(quote 1 MOVE quote 2)" }),
  ],
  [
    "into a callout",
    { side: "below", of: "note 1" },
    page_({ note: "callout(note 1 MOVE note 2)" }),
  ],
  [
    "into an open toggle, first",
    { side: "above", of: "inside 1" },
    page_({ open: "toggle(open MOVE inside 1 inside 2)" }),
  ],
  [
    "into an open toggle, last",
    { side: "below", of: "inside 2" },
    page_({ open: "toggle(open inside 1 inside 2 MOVE)" }),
  ],
  [
    "into a closed toggle by a push",
    { side: "below", of: "shut", push: 60 },
    page_({ shut: "toggle(shut hidden MOVE)" }),
  ],
  [
    "between two closed blocks",
    { side: "above", of: "shut" },
    page_({ open: `${REST.open} / MOVE` }),
  ],
  [
    "into a column",
    { side: "below", of: "left 1" },
    page_({ columns: "columns(column(left 1 MOVE left 2) column(right))" }),
  ],
  [
    "into the other column",
    { side: "above", of: "right" },
    page_({ columns: "columns(column(left 1 left 2) column(MOVE right))" }),
  ],
  ["last on the page", { side: "below", of: "end" }, page_({}, " / MOVE")],
  [
    "inside a task by a push",
    { side: "below", of: "three", push: 40 },
    page_({ tasks: "tasks([x one] [  two tasks([  two a] [x two b])] [x three MOVE])" }),
  ],
  [
    "out one level by a pull",
    { side: "below", of: "two b", push: -40 },
    page_({ tasks: "tasks([x one] [  two tasks([  two a] [x two b])]) / MOVE / tasks([x three])" }),
  ],
];
for (const [name, where, result] of GAPS)
  test(`EC-DND-22 a paragraph goes ${name}`, async ({ page }) => {
    await open(page, PAGE, ["open"]);
    const before = await outline(page);
    await grab(page, "MOVE");
    await aim(page, where);
    await expect(page.locator(".satrain-drop-indicator")).toBeVisible();
    await page.mouse.up();
    expect(await outline(page)).toBe(result);
    await undo(page);
    expect(await outline(page)).toBe(before);
  });

for (const [name, side, of, result] of [
  ["the last of the bullets", "below", "b", "MOVE / bullets([a] [b] [ITEM]) / numbers([n] [m])"],
  ["the first number", "above", "n", "MOVE / bullets([a] [b]) / numbers([ITEM] [n] [m])"],
] as const)
  test(`EC-DND-22 between two lists an item goes to the one the pointer is on: ${name}`, async ({
    page,
  }) => {
    const list = (type: string, ...items: string[]) =>
      wrap(type, ...items.map((text) => wrap("listItem", p(text))));
    await open(page, [
      list("bulletList", "ITEM"),
      p("MOVE"),
      list("bulletList", "a", "b"),
      list("orderedList", "n", "m"),
    ]);
    await grab(page, "ITEM");
    await aim(page, { side, of });
    await expect(page.locator(".satrain-drop-indicator")).toBeVisible();
    await page.mouse.up();
    expect(await outline(page)).toBe(result);
  });

for (const [name, push, result] of [
  ["at their level", undefined, "tasks([x one tasks([  two a]) bullets([ITEM])] [  two])"],
  [
    "one level out by a pull",
    -40,
    "tasks([x one tasks([  two a])]) / bullets([ITEM]) / tasks([  two])",
  ],
] as const)
  test(`EC-DND-22 an item of another kind goes under the last sub-task ${name}`, async ({
    page,
  }) => {
    const sub = wrap("taskList", task(false, "two a"));
    await open(page, [
      wrap("bulletList", li("ITEM")),
      p("MOVE"),
      wrap("taskList", task(true, "one", sub), task(false, "two")),
    ]);
    await grab(page, "ITEM");
    await aim(page, { side: "below", of: "two a", ...(push ? { push } : {}) });
    await page.mouse.up();
    expect(await outline(page)).toBe(`MOVE / ${result}`);
  });

test("EC-DND-22 beside a block makes columns, and back out they go", async ({ page }) => {
  await open(page, [p("MOVE"), p("one"), p("two")]);
  await grab(page, "MOVE");
  const box = await line(page, "one").boundingBox();
  if (!box) throw new Error("no line");
  await page.mouse.move(box.x + box.width - 6, box.y + box.height / 2, { steps: 10 });
  await expect(page.locator('.satrain-drop-indicator[data-axis="y"]')).toBeVisible();
  await page.mouse.up();
  expect(await outline(page)).toBe("columns(column(one) column(MOVE)) / two");
  await grab(page, "MOVE");
  await aim(page, { side: "below", of: "two" });
  await page.mouse.up();
  expect(await outline(page)).toBe("one / two / MOVE");
});

test("EC-DND-22 a closed toggle opens when a block is held over it, and closes again when it is let go elsewhere", async ({
  page,
}) => {
  await open(page, [p("MOVE"), toggle("shut", p("hidden")), p("end")]);
  await grab(page, "MOVE");
  await aim(page, { side: "below", of: "shut" });
  await expect(line(page, "hidden")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(line(page, "hidden")).toBeHidden();
  expect(await outline(page)).toBe("MOVE / toggle(shut hidden) / end");
});

test("EC-DND-22 with Alt a copy is dropped and the block stays", async ({ page }) => {
  await open(page, [p("MOVE"), wrap("taskList", task(true, "one"), task(false, "two"))]);
  await grab(page, "MOVE");
  await page.keyboard.down("Alt");
  await aim(page, { side: "below", of: "one" });
  await expect(page.locator(".satrain-drag-ghost[data-copy]")).toBeVisible();
  await page.mouse.up();
  await page.keyboard.up("Alt");
  expect(await outline(page)).toBe("MOVE / tasks([x one]) / MOVE / tasks([  two])");
  const ids = await page.evaluate(() => {
    const out: string[] = [];
    window.__satrain?.["doc"]?.tiptap.state.doc.descendants((n) => {
      if (typeof n.attrs["id"] === "string") out.push(n.attrs["id"]);
    });
    return out;
  });
  expect(new Set(ids).size).toBe(ids.length);
});

test("EC-DND-22 several blocks move together, in order", async ({ page }) => {
  await open(page, [
    p("MOVE"),
    p("second"),
    wrap("taskList", task(true, "one"), task(false, "two")),
  ]);
  await line(page, "MOVE").click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Shift+ArrowDown");
  await grab(page, "MOVE");
  await aim(page, { side: "below", of: "one" });
  await expect(page.locator(".satrain-drag-count")).toHaveText("2");
  await page.mouse.up();
  expect(await outline(page)).toBe("tasks([x one]) / MOVE / second / tasks([  two])");
});

test("EC-DND-11 the move keys walk a block through a list and out again, one undo step each", async ({
  page,
}) => {
  await open(page, [p("MOVE"), wrap("taskList", task(true, "one"), task(false, "two")), p("end")]);
  await line(page, "MOVE").click();
  const seen: string[] = [];
  for (let i = 0; i < 3; i++) {
    const was = await outline(page);
    await page.keyboard.press("ControlOrMeta+Shift+ArrowDown");
    await expect.poll(() => outline(page)).not.toBe(was);
    seen.push(await outline(page));
  }
  expect(seen).toEqual([
    "tasks([x one]) / MOVE / tasks([  two]) / end",
    "tasks([x one] [  two]) / MOVE / end",
    "tasks([x one] [  two]) / end / MOVE",
  ]);
  for (const was of [seen[1], seen[0]]) {
    await undo(page);
    expect(await outline(page)).toBe(was);
  }
});

test("EC-SEL-24 dropped blocks stay selected as blocks, without a second selection on top", async ({
  page,
}) => {
  await open(page, OWNERS_CASE);
  await grab(page, "MOVE");
  await aim(page, { side: "below", of: "one" });
  await page.mouse.up();
  const type = () =>
    page.evaluate(
      () => window.__satrain?.["doc"]?.tiptap.state.selection.toJSON() as { type: string },
    );
  expect((await type()).type).toBe("satrainBlockRange");
  // The browser reports the text of the table as selected, as it does after a repaint.
  await page.evaluate(() => {
    const cells = document.querySelectorAll(".ProseMirror td p");
    const [first, last] = [cells[0]?.firstChild, cells[cells.length - 1]?.firstChild];
    if (first && last)
      getSelection()?.setBaseAndExtent(first, 0, last, last.textContent?.length ?? 0);
  });
  await page.waitForTimeout(100);
  expect((await type()).type).toBe("satrainBlockRange");
  await expect(page.locator(".satrain-bubble")).toBeHidden();
  await line(page, "end").click();
  await expect.poll(async () => (await type()).type).toBe("text");
});

test("EC-HND-07 blocks with a view of their own carry their id, and slide when something above goes", async ({
  page,
}) => {
  await open(
    page,
    [
      p("one"),
      p("two"),
      {
        type: "toggle",
        content: [
          { type: "toggleSummary", content: [{ type: "text", text: "title" }] },
          { type: "toggleContent", content: [p("inside")] },
        ],
      },
      { type: "mathBlock", attrs: { latex: "x^2" } },
    ],
    [],
    "no-preference",
  );
  // The handle and the motion come in one late chunk, just after the page.
  await line(page, "one").hover();
  await expect(page.locator(".satrain-handle[data-ready]")).toBeVisible();
  const bare = await page.evaluate(() => {
    const tiptap = window.__satrain?.["doc"]?.tiptap;
    const out: string[] = [];
    tiptap?.state.doc.forEach((node, pos) => {
      const el = tiptap.view.nodeDOM(pos) as HTMLElement;
      if ((el.querySelector("table") ?? el).dataset["id"] !== node.attrs["id"])
        out.push(node.type.name);
    });
    return out;
  });
  expect(bare).toEqual([]);
  // Every slide and fade is written down: the contents of a toggle appear in place, never from a corner.
  await page.evaluate(() => {
    const seen: { text: string; how: string }[] = [];
    Object.assign(window, { __moves: seen });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (frames, options) {
      const first = (Array.isArray(frames) ? frames[0] : null) ?? {};
      seen.push({ text: this.textContent ?? "", how: Object.keys(first).join() });
      return animate.call(this, frames, options);
    };
  });
  const moves = () =>
    page.evaluate(() =>
      (window as unknown as { __moves: { text: string; how: string }[] }).__moves.splice(0),
    );
  await page.locator(".ProseMirror .satrain-toggle__chevron").first().click();
  await expect(line(page, "inside")).toBeVisible();
  expect((await moves()).filter((m) => m.text === "inside")).toEqual([
    { text: "inside", how: "opacity" },
  ]);
  await line(page, "two").click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Backspace");
  await expect(line(page, "two")).toHaveCount(0);
  expect((await moves()).some((m) => m.text.includes("title") && m.how === "translate")).toBe(true);
});

for (const [name, locale] of [
  ["left to right", "en"],
  ["right to left", "ar"],
] as const)
  test(`EC-DND-23 a dropped block starts its way where the copy was let go (${name})`, async ({
    page,
  }) => {
    const block = wrap("table", wrap("tableRow", cell("MOVE"), cell("x")));
    await open(page, [block, TWO, p("end")], [], "no-preference", locale);
    await grab(page, "MOVE");
    await aim(page, { side: "below", of: "one" });
    await page.evaluate(() => {
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        if (this.matches(".tableWrapper") && Array.isArray(frames)) {
          const by = Number.parseFloat(String(frames[0]?.["translate"]));
          const r = this.querySelector("table")?.getBoundingClientRect();
          if (r) Object.assign(window, { __start: [r.left + by, r.right + by] });
        }
        return animate.call(this, frames, options);
      };
    });
    const copy = await page.locator(".satrain-drag-ghost").boundingBox();
    await page.mouse.up();
    const start = await page.evaluate(() => (window as unknown as { __start?: number[] }).__start);
    if (!copy || !start) throw new Error("no copy, or the table did not travel");
    const side = locale === "en" ? 0 : 1;
    expect(Math.abs((start[side] ?? 0) - (copy.x + side * copy.width))).toBeLessThanOrEqual(1);
  });

for (const [name, locale, words, x] of [
  ["left to right", "en", "MOVE", 850],
  ["right to left", "ar", "انقل", 430],
  ["Arabic in an English page", "en", "انقل", 430],
  ["English in an Arabic page", "ar", "MOVE", 850],
] as const)
  test(`EC-DND-23 let go far from the first letter, a block travels from there and nothing scrolls sideways (${name})`, async ({
    page,
  }) => {
    const lines = Array.from({ length: 20 }, (_, i) => p(`${i + 1}`));
    await open(page, [p(words), ...lines], [], "no-preference", locale);
    // An editor of a fixed height scrolls by itself.
    await page.addStyleTag({
      content:
        ".pg-doc .satrain-editor-body{overflow:auto!important;height:430px!important;flex:none!important}",
    });
    await grab(page, words);
    const to = await line(page, "3").boundingBox();
    if (!to) throw new Error("no line");
    await page.mouse.move(x, to.y + to.height - 3, { steps: 8 });
    await page.waitForTimeout(160);
    await page.evaluate((words) => {
      const seen: { side: number; from: number; to: number }[] = [];
      const log = Object.assign(window, { __travel: seen, __copy: [0, 0] });
      const look = (): void => {
        const body = document.querySelector<HTMLElement>(".pg-doc .satrain-editor-body");
        const copy = document
          .querySelector<HTMLElement>(".satrain-drag-ghost")
          ?.getBoundingClientRect();
        const el = [...(body?.getElementsByTagName("p") ?? [])].find(
          (n) => n.textContent === words,
        );
        const r = el?.getBoundingClientRect();
        if (copy) log.__copy = [copy.left, copy.right];
        else if (r) seen.push({ side: body?.scrollLeft ?? 0, from: r.left, to: r.right });
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
      // The first place of all: a busy computer may miss it in the frames.
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (frames, options) {
        if (this.textContent === words && Array.isArray(frames)) {
          const by = Number.parseFloat(String(frames[0]?.["translate"]));
          const r = this.getBoundingClientRect();
          Object.assign(window, { __start: [r.left + by, r.right + by] });
        }
        return animate.call(this, frames, options);
      };
    }, words);
    await page.waitForTimeout(60);
    await page.mouse.up();
    await page.waitForTimeout(600);
    const { start, copy, travel } = await page.evaluate(() => {
      const w = window as unknown as {
        __start?: number[];
        __copy: number[];
        __travel: { side: number; from: number; to: number }[];
      };
      return { start: w.__start, copy: w.__copy, travel: w.__travel };
    });
    const side = words === "MOVE" ? 0 : 1;
    expect(Math.abs((start?.[side] ?? 0) - (copy[side] ?? 0))).toBeLessThanOrEqual(1);
    expect([...new Set(travel.map((f) => f.side))]).toEqual([0]);
    // The caret is where the block is: the next key goes on from there, not from the start of the page.
    await page.keyboard.press("ArrowDown");
    await page.keyboard.type("!");
    expect(await outline(page)).toContain(`3 / ${words} / `);
    expect(await outline(page)).toMatch(/ \/ (!4|4!) \/ /);
  });

/** Everything around the text that is not at its beginning across, in every frame and at every scroll between two of them. */
async function watchSideways(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const around: Element[] = [];
    let el: Element | null = document.querySelector<HTMLElement>(".pg-doc .satrain-prose");
    for (; el; el = el.parentElement) around.push(el);
    const log = Object.assign(window, { __sideways: [] as string[], __frames: 0 });
    const look = (): void => {
      for (const one of around)
        if (one.scrollLeft !== 0)
          log.__sideways.push(`${one.tagName}.${one.className} ${one.scrollLeft}`);
      if (scrollX !== 0) log.__sideways.push(`window ${scrollX}`);
    };
    const frame = (): void => {
      log.__frames++;
      look();
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    document.addEventListener("scroll", look, true);
  });
  return async () => {
    const seen = await page.evaluate(() => {
      const w = window as unknown as { __sideways: string[]; __frames: number };
      return { sideways: [...new Set(w.__sideways)], frames: w.__frames };
    });
    expect(seen.frames).toBeGreaterThan(10);
    return seen.sideways;
  };
}

for (const width of [480, 1100])
  for (const locale of ["en", "ar"] as const)
    test(`EC-DND-23 neither the page nor the editor scrolls sideways, from the press until the block has landed (${width} wide, ${locale})`, async ({
      page,
    }) => {
      const words = locale === "en" ? "MOVE" : "انقل";
      const lines = Array.from({ length: 40 }, (_, i) => p(`${i + 1}`));
      for (const scrolls of ["the page", "the editor"])
        for (const place of ["far along the line", "at the edge of the window"]) {
          const say = `${place}, ${scrolls} scrolls`;
          // A page nobody has pressed yet: the drop gives the editor its first focus, and that is what used to scroll.
          await open(page, [p(words), ...lines], [], "no-preference", locale);
          await page.setViewportSize({ width, height: 700 });
          if (scrolls === "the editor")
            await page.addStyleTag({
              content:
                ".pg-doc .satrain-editor-body{overflow:auto!important;height:430px!important;flex:none!important}",
            });
          await settled(page);
          const sideways = await watchSideways(page);
          await grab(page, words);
          const to = await line(page, "3").boundingBox();
          if (!to) throw new Error("no line");
          const far = to.x + to.width * (locale === "en" ? 0.91 : 0.09);
          const edge = locale === "en" ? width - 30 : 30;
          const x = place === "far along the line" ? far : edge;
          await page.mouse.move(x, to.y + to.height - 3, { steps: 8 });
          await page.waitForTimeout(160);
          await page.mouse.up();
          await page.waitForTimeout(40);
          // A key while the block is still on its way brings the caret into view, too.
          await page.keyboard.press("ArrowDown");
          await page.waitForTimeout(600);
          // With room for it, a block let go at the edge stands beside the line.
          const beside = x === edge && width > 1000;
          expect(await outline(page), say).toContain(
            beside ? `2 / columns(column(3) column(${words})) / 4` : `3 / ${words} / 4`,
          );
          expect(await sideways(), say).toEqual([]);
        }
    });
