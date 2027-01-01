import { expect, type Locator, type Page, test } from "@playwright/test";
import { docSurface, settled } from "./helpers.ts";

/**
 * Block drag and drop edge cases (docs/internals/edge-cases.md EC-DND): the whole subtree moves (02), files are placed by where they drop and
 * ignored outside the editor (07), two editors do not trade blocks (08), a drag survives remote edits (10) and a database
 * card does not start a block drag (12).
 */

const p = (text: string): unknown => ({ type: "paragraph", content: [{ type: "text", text }] });
const item = (text: string, ...more: unknown[]): unknown => ({
  type: "listItem",
  content: [p(text), ...more],
});
const bullets = (...items: unknown[]): unknown => ({ type: "bulletList", content: items });

const DOC = {
  type: "doc",
  content: [
    p("First"),
    bullets(item("parent", bullets(item("child a"), item("child b"))), item("sibling")),
    {
      type: "toggle",
      content: [
        { type: "toggleSummary", content: [{ type: "text", text: "Toggle head" }] },
        { type: "toggleContent", content: [p("toggle body")] },
      ],
    },
    {
      type: "columns",
      content: [
        { type: "column", content: [p("left")] },
        { type: "column", content: [p("right")] },
      ],
    },
    p("Last"),
  ],
};

async function open(page: Page, doc: unknown = DOC): Promise<void> {
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto("/");
  await expect(docSurface(page)).toBeVisible();
  await page.evaluate((json) => window.__satrain?.["doc"]?.setContent(json as never), doc);
  await page.evaluate(() => document.fonts.ready);
}

/** The document as nested text: `parent > child a, child b` per top-level block. */
const outline = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    window.__satrain?.["doc"]?.tiptap.state.doc.forEach((n) => {
      const texts: string[] = [];
      n.descendants((d) => {
        if (d.isText) texts.push(d.text ?? "");
      });
      out.push(texts.join(" | "));
    });
    return out;
  });

const textOf = (page: Page, text: string): Locator =>
  docSurface(page)
    .locator("p, .satrain-toggle__summary")
    .filter({ hasText: new RegExp(`^${text}$`) })
    .first();

/** Drag the block whose own text is `from` by its handle onto the upper half of the block `to`. */
async function dragOnto(page: Page, from: string, to: string): Promise<void> {
  await settled(page); // what moved just now has arrived
  const src = await textOf(page, from).boundingBox();
  if (!src) throw new Error(`no box for ${from}`);
  await page.mouse.move(2, 2);
  await page.waitForTimeout(250);
  await page.mouse.move(src.x + 20, src.y + src.height / 2);
  await page.mouse.move(src.x + 24, src.y + src.height / 2);
  const grip = page.getByRole("button", { name: /Drag to move/ });
  await expect(grip).toBeVisible();
  await page.waitForTimeout(200);
  const g = await grip.boundingBox();
  const dst = await textOf(page, to).boundingBox();
  if (!g || !dst) throw new Error("no grip or target");
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + 10, g.y + 10, { steps: 3 });
  await page.mouse.move(dst.x + 60, dst.y + 2, { steps: 14 });
  await expect(page.locator(".satrain-drop-indicator")).toBeVisible();
  await page.mouse.up();
}

/** Hover at (x, y) and drag the handle that appears onto the upper half of the block `to`. */
async function dragFrom(page: Page, at: { x: number; y: number }, to: string): Promise<void> {
  await page.mouse.move(2, 2);
  await page.waitForTimeout(250);
  await page.mouse.move(at.x, at.y);
  await page.mouse.move(at.x + 3, at.y);
  const grip = page.getByRole("button", { name: /Drag to move/ });
  await expect(grip).toBeVisible();
  await page.waitForTimeout(200);
  const g = await grip.boundingBox();
  const dst = await textOf(page, to).boundingBox();
  if (!g || !dst) throw new Error("no grip or target");
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + 10, g.y + 10, { steps: 3 });
  await page.mouse.move(dst.x + 60, dst.y + 2, { steps: 14 });
  await expect(page.locator(".satrain-drop-indicator")).toBeVisible();
  await page.mouse.up();
}

test("EC-DND-02 a list item takes its sub-items along, a toggle its body, a column its blocks", async ({
  page,
}) => {
  await open(page);
  expect((await outline(page))[1]).toBe("parent | child a | child b | sibling");
  await dragOnto(page, "parent", "First");
  expect(await outline(page)).toEqual([
    "parent | child a | child b",
    "First",
    "sibling",
    "Toggle head | toggle body",
    "left | right",
    "Last",
  ]);
  await dragOnto(page, "Toggle head", "First");
  expect((await outline(page)).slice(0, 3)).toEqual([
    "parent | child a | child b",
    "Toggle head | toggle body",
    "First",
  ]);
  // The columns block itself: chosen as a whole in the menu of a block in it, any handle in it takes all of it.
  await settled(page);
  const right = await textOf(page, "right").boundingBox();
  if (!right) throw new Error("no second column");
  await page.mouse.move(right.x + 20, right.y + right.height / 2);
  await page.mouse.move(right.x + 24, right.y + right.height / 2);
  await page.getByRole("button", { name: /Drag to move/ }).click();
  await page.getByRole("menuitem", { name: "Columns", exact: true }).click();
  await page.getByRole("menuitem", { name: "Select all columns" }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await dragOnto(page, "right", "First");
  expect((await outline(page)).slice(0, 4)).toEqual([
    "parent | child a | child b",
    "Toggle head | toggle body",
    "left | right",
    "First",
  ]);
});

/** A real PNG as bytes (so the content sniffer sees genuine magic numbers). */
async function png(page: Page): Promise<number[]> {
  return page.evaluate(async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 60;
    canvas.height = 40;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#3b82f6";
    ctx.fillRect(0, 0, 60, 40);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/png"));
    return Array.from(new Uint8Array((await blob?.arrayBuffer()) ?? new ArrayBuffer(0)));
  });
}

/** Drop a file at a point of the page; returns whether the page's default (navigating to the file) was prevented. */
async function dropAt(
  page: Page,
  bytes: number[],
  at: { x: number; y: number },
): Promise<{ prevented: boolean }> {
  return page.evaluate(
    ([data, x, y]) => {
      const target = document.elementFromPoint(x as number, y as number) ?? document.body;
      const dt = new DataTransfer();
      dt.items.add(
        new File([new Uint8Array(data as number[])], "dropped.png", { type: "image/png" }),
      );
      const over = new DragEvent("dragover", {
        bubbles: true,
        cancelable: true,
        dataTransfer: dt,
        clientX: x as number,
        clientY: y as number,
      });
      target.dispatchEvent(over);
      const drop = new DragEvent("drop", {
        bubbles: true,
        cancelable: true,
        dataTransfer: dt,
        clientX: x as number,
        clientY: y as number,
      });
      target.dispatchEvent(drop);
      return { prevented: drop.defaultPrevented };
    },
    [bytes, at.x, at.y] as const,
  );
}

const kinds = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    window.__satrain?.["doc"]?.tiptap.state.doc.forEach((n) => {
      out.push(n.type.name === "paragraph" ? n.textContent : n.type.name);
    });
    return out;
  });

/** Hold the block `from` by its handle and hover the upper half of `over`; the caller edits the document, then releases. */
async function hold(page: Page, from: string, over: string): Promise<{ x: number; y: number }> {
  const src = await textOf(page, from).boundingBox();
  const dst = await textOf(page, over).boundingBox();
  if (!src || !dst) throw new Error("no box");
  await page.mouse.move(2, 2);
  await page.mouse.move(src.x + 20, src.y + 8);
  await page.mouse.move(src.x + 24, src.y + 8);
  const g = await page.getByRole("button", { name: /Drag to move/ }).boundingBox();
  if (!g) throw new Error("no grip");
  await page.mouse.move(g.x + 16, g.y + 16);
  await page.mouse.down();
  await page.mouse.move(g.x + 26, g.y + 6, { steps: 3 });
  await page.mouse.move(dst.x + 60, dst.y + 2, { steps: 10 });
  await expect(page.locator(".satrain-drop-indicator")).toBeVisible();
  return { x: dst.x + 62, y: dst.y + 3 };
}

const plain = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    window.__satrain?.["doc"]?.tiptap.state.doc.forEach((n) => void out.push(n.textContent));
    return out;
  });

const four = { type: "doc", content: [p("one"), p("two"), p("three"), p("four")] };

test("EC-DND-10 a block held over a target stays aimed at it while others insert text above", async ({
  page,
}) => {
  await open(page, four);
  const at = await hold(page, "four", "two");
  await page.evaluate(() =>
    window.__satrain?.["doc"]?.tiptap.commands.insertContentAt(0, [
      { type: "paragraph", content: [{ type: "text", text: "remote 1" }] },
      { type: "paragraph", content: [{ type: "text", text: "remote 2" }] },
    ]),
  );
  await page.mouse.move(at.x, at.y, { steps: 2 });
  await page.mouse.up();
  await expect
    .poll(() => plain(page))
    .toEqual(["remote 1", "remote 2", "one", "four", "two", "three"]);
});

test("EC-DND-10 when the target block is deleted mid-drag the move is canceled and says so", async ({
  page,
}) => {
  await open(page, four);
  const at = await hold(page, "four", "two");
  await page.evaluate(() => {
    const v = window.__satrain?.["doc"]?.tiptap.view;
    if (!v) throw new Error("no view");
    let pos = 0;
    v.state.doc.forEach((n, off) => {
      if (n.textContent === "two") pos = off;
    });
    const node = v.state.doc.nodeAt(pos);
    if (node) v.dispatch(v.state.tr.delete(pos, pos + node.nodeSize));
  });
  await page.mouse.move(at.x, at.y, { steps: 2 });
  await page.mouse.up();
  await expect(page.getByRole("status").filter({ hasText: /Move canceled/ })).toHaveCount(1);
  expect(await plain(page)).toEqual(["one", "three", "four"]);
  await expect(page.locator(".satrain-drop-indicator")).toHaveCount(0);
});

test("EC-DND-24 a page that changes in the moment the pointer moved is read with the pointer where it is", async ({
  page,
}) => {
  await open(page, four);
  await page.evaluate(() =>
    window.addEventListener("pointerdown", (e) => {
      document.body.dataset["pointer"] = String(e.pointerId);
    }),
  );
  await hold(page, "four", "three");
  // Up to "two", and somebody deletes it before the next frame.
  await page.evaluate(() => {
    const v = window.__satrain?.["doc"]?.tiptap.view;
    const two = [...(v?.dom.querySelectorAll("p") ?? [])].find((e) => e.textContent === "two");
    if (!v || !two) throw new Error("no line");
    const at = two.getBoundingClientRect();
    two.dispatchEvent(
      new PointerEvent("pointermove", {
        pointerId: Number(document.body.dataset["pointer"]),
        pointerType: "mouse",
        buttons: 1,
        bubbles: true,
        clientX: at.left + 60,
        clientY: at.top + 2,
      }),
    );
    const pos = v.posAtDOM(two, 0) - 1;
    v.dispatch(v.state.tr.delete(pos, pos + 5));
  });
  await expect(page.getByRole("status").filter({ hasText: /Move canceled/ })).toHaveCount(1);
  await page.mouse.up();
  expect(await plain(page)).toEqual(["one", "three", "four"]);
});

const table = {
  type: "table",
  content: [
    {
      type: "tableRow",
      content: [
        { type: "tableCell", content: [p("c1")] },
        { type: "tableCell", content: [p("c2")] },
      ],
    },
  ],
};

test("EC-SRT-12 blocks in a column are reordered in it by keyboard and by drag, and an embedded editor moves as one piece", async ({
  page,
}) => {
  const inner = { type: "doc", content: [p("inner one"), p("inner two")] };
  await open(page, {
    type: "doc",
    content: [
      p("Top"),
      {
        type: "columns",
        content: [
          { type: "column", content: [p("l1"), p("l2"), p("l3")] },
          { type: "column", content: [p("r1")] },
        ],
      },
      { type: "island", attrs: { doc: inner } },
      p("Last"),
    ],
  });
  /** `Top | [l1 l2 l3 / r1] | <inner one inner two> | Last` */
  const shape = (): Promise<string> =>
    page.evaluate(() => {
      const out: string[] = [];
      const texts = (json: unknown): string =>
        [...JSON.stringify(json).matchAll(/"text":"([^"]*)"/g)].map((m) => m[1]).join(" ");
      window.__satrain?.["doc"]?.tiptap.state.doc.forEach((n) => {
        if (n.type.name === "columns")
          out.push(`[${n.content.content.map((c) => texts(c.toJSON())).join(" / ")}]`);
        else out.push(n.type.name === "island" ? `<${texts(n.attrs["doc"])}>` : n.textContent);
      });
      return out.join(" | ");
    });
  await expect.poll(shape).toBe("Top | [l1 l2 l3 / r1] | <inner one inner two> | Last");

  // Keyboard: up to the top of its column (one more leaves it, EC-DND-22).
  await textOf(page, "l3").click();
  for (let i = 0; i < 2; i++) await page.keyboard.press("ControlOrMeta+Shift+ArrowUp");
  await expect.poll(shape).toBe("Top | [l3 l1 l2 / r1] | <inner one inner two> | Last");

  // Drag: within the column.
  await dragOnto(page, "l2", "l1");
  await expect.poll(shape).toBe("Top | [l3 l2 l1 / r1] | <inner one inner two> | Last");

  // The embedded editor goes with all it holds, in one undo step.
  const frame = docSurface(page).locator("[data-type=island], .satrain-island").first();
  const box = await frame.boundingBox();
  if (!box) throw new Error("no embedded editor");
  await dragFrom(page, { x: box.x + 6, y: box.y + 6 }, "Top");
  await expect.poll(shape).toBe("<inner one inner two> | Top | [l3 l2 l1 / r1] | Last");
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(shape).toBe("Top | [l3 l2 l1 / r1] | <inner one inner two> | Last");
});

test("EC-DND-07 a dropped file lands by its coordinates: after the block, inside a table cell, nowhere when outside the editor", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto("/?media");
  await expect(docSurface(page)).toBeVisible();
  const fresh = (): Promise<void> =>
    page.evaluate((json) => window.__satrain?.["doc"]?.setContent(json as never), {
      type: "doc",
      content: [p("one"), p("two"), table, p("three")],
    });
  const bytes = await png(page);
  const at = async (find: string, dy: number): Promise<{ x: number; y: number }> => {
    const b = await textOf(page, find).boundingBox();
    if (!b) throw new Error(`no box for ${find}`);
    return { x: b.x + 10, y: dy > 0 ? b.y + dy : b.y + b.height + dy };
  };

  await fresh();
  await dropAt(page, bytes, await at("two", -3));
  await expect.poll(() => kinds(page)).toEqual(["one", "two", "image", "table", "three"]);

  await fresh();
  await dropAt(page, bytes, await at("c2", -5));
  await expect
    .poll(() =>
      page.evaluate(() => {
        const cells: string[] = [];
        window.__satrain?.["doc"]?.tiptap.state.doc.descendants((n) => {
          if (n.type.name === "tableCell")
            cells.push(n.content.content.map((c) => c.type.name).join("+"));
        });
        return cells;
      }),
    )
    // Dropped, it brings no empty line: the person points and does not write on (EC-MED-46).
    .toEqual(["paragraph", "paragraph+image"]);

  // Outside the editor (the page margin): the document is untouched.
  await fresh();
  await dropAt(page, bytes, { x: 4, y: 4 });
  await page.waitForTimeout(300);
  expect(await kinds(page)).toEqual(["one", "two", "table", "three"]);
});

test("EC-DND-07 a file dropped on the upper half of a block lands before it, where a block may stand there", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto("/?media");
  await expect(docSurface(page)).toBeVisible();
  const list = {
    type: "bulletList",
    content: [
      { type: "listItem", content: [p("i1")] },
      { type: "listItem", content: [p("i2")] },
    ],
  };
  const fresh = (): Promise<void> =>
    page.evaluate((json) => window.__satrain?.["doc"]?.setContent(json as never), {
      type: "doc",
      content: [p("one"), p("two"), { type: "divider" }, table, list, p("three")],
    });
  const bytes = await png(page);
  const surface = docSurface(page);
  const drop = async (target: Locator, half: "upper" | "lower"): Promise<void> => {
    const b = await target.boundingBox();
    if (!b) throw new Error("no box");
    await dropAt(page, bytes, { x: b.x + 10, y: half === "upper" ? b.y + 2 : b.y + b.height - 2 });
  };
  const cells = (): Promise<string[]> =>
    page.evaluate(() => {
      const out: string[] = [];
      window.__satrain?.["doc"]?.tiptap.state.doc.descendants((n) => {
        if (n.type.name === "tableCell")
          out.push(n.content.content.map((c) => c.type.name).join("+"));
      });
      return out;
    });

  await fresh();
  await drop(textOf(page, "one"), "upper");
  await expect
    .poll(() => kinds(page))
    .toEqual(["image", "one", "two", "divider", "table", "bulletList", "three"]);
  await page.keyboard.press("ControlOrMeta+z");
  await expect
    .poll(() => kinds(page))
    .toEqual(["one", "two", "divider", "table", "bulletList", "three"]);

  await fresh();
  await drop(textOf(page, "two"), "upper");
  await expect
    .poll(() => kinds(page))
    .toEqual(["one", "image", "two", "divider", "table", "bulletList", "three"]);

  // A block without text: both halves.
  for (const [half, order] of [
    ["upper", ["one", "two", "image", "divider", "table", "bulletList", "three"]],
    ["lower", ["one", "two", "divider", "image", "table", "bulletList", "three"]],
  ] as const) {
    await fresh();
    const line = await surface.locator("hr").boundingBox();
    if (!line) throw new Error("no divider");
    await dropAt(page, bytes, { x: line.x + 10, y: line.y + (half === "upper" ? -2 : 3) });
    await expect.poll(() => kinds(page)).toEqual(order);
  }

  await fresh();
  await drop(textOf(page, "c2"), "upper");
  await expect.poll(() => cells()).toEqual(["paragraph", "image+paragraph"]);

  // On the upper half of the first item the file goes in front of the list, on that of a later one between the two.
  await fresh();
  await drop(textOf(page, "i1"), "upper");
  await expect
    .poll(() => kinds(page))
    .toEqual(["one", "two", "divider", "table", "image", "bulletList", "three"]);
  await fresh();
  await drop(textOf(page, "i2"), "upper");
  await expect
    .poll(() => kinds(page))
    .toEqual(["one", "two", "divider", "table", "bulletList", "image", "bulletList", "three"]);
});

test("EC-DND-08 a block handle never moves a block into the other editor on the page", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1500, height: 1000 });
  await page.goto("/collab.html?diagnostics");
  const editors = page.locator(".satrain-prose[contenteditable=true]");
  await expect(editors).toHaveCount(2);
  const snapshot = (): Promise<string[][]> =>
    page.evaluate(() =>
      Object.values(window.__satrain ?? {}).map((e) => {
        const out: string[] = [];
        e.tiptap.state.doc.forEach((n) => void out.push(n.textContent));
        return out;
      }),
    );
  const before = await snapshot();
  const from = await editors.nth(0).locator("p").first().boundingBox();
  const to = await editors.nth(1).locator("p").first().boundingBox();
  if (!from || !to) throw new Error("no boxes");
  await page.mouse.move(2, 2);
  await page.mouse.move(from.x + 20, from.y + 8);
  await page.mouse.move(from.x + 24, from.y + 8);
  const grip = page.getByRole("button", { name: /Drag to move/ });
  await expect(grip).toBeVisible();
  const g = await grip.boundingBox();
  if (!g) throw new Error("no grip");
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
  await page.mouse.down();
  await page.mouse.move(g.x + 10, g.y + 10, { steps: 3 });
  await page.mouse.move(to.x + 60, to.y + 2, { steps: 14 });
  // Over the other editor there is no drop position at all.
  await expect(page.locator(".satrain-drop-indicator")).toBeHidden();
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(await snapshot()).toEqual(before);
});

test("EC-DND-12 dragging a database card or row out of its block never starts a block drag", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 1000 });
  for (const view of ["gallery", "list"]) {
    await page.goto(`/database.html?view=${view}&diagnostics`);
    const items = page.locator(view === "gallery" ? ".satrain-db-card" : ".satrain-db-list__row");
    await expect(items.first()).toBeVisible();
    const blocks = (): Promise<string[]> =>
      page.evaluate(() => {
        const out: string[] = [];
        window.__satrain?.["db"]?.tiptap.state.doc.forEach((n) => void out.push(n.type.name));
        return out;
      });
    const before = await blocks();
    expect(before.slice(-3)).toEqual(["paragraph", "database", "paragraph"]);
    const a = await items.nth(0).boundingBox();
    const after = await page
      .getByText("Huda answers questions every morning at 9:30.")
      .boundingBox();
    if (!a || !after) throw new Error("no boxes");
    await page.mouse.move(a.x + 20, a.y + 20);
    await page.mouse.down();
    await page.mouse.move(a.x + 40, a.y + 60, { steps: 4 });
    // Dragged all the way out to the paragraph below the database.
    await page.mouse.move(after.x + 60, after.y + 2, { steps: 12 });
    await expect(page.locator(".satrain-drop-indicator")).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: /Moved/ })).toHaveCount(0);
    await page.mouse.up();
    expect(await blocks()).toEqual(before);
  }
});

test("EC-DND-25 files held over the text show the line where they land, in every kind of block", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1200, height: 1000 });
  await page.goto("/?media");
  await expect(docSurface(page)).toBeVisible();
  const bytes = await png(page);
  const line = page.locator(".satrain-drop-indicator");
  const send = (type: string, at: { x: number; y: number }, files = true): Promise<void> =>
    page.evaluate(
      ([kind, data, x, y, withFile]) => {
        const dt = new DataTransfer();
        if (withFile)
          dt.items.add(
            new File([new Uint8Array(data as number[])], "a.png", { type: "image/png" }),
          );
        else dt.setData("text/plain", "words");
        const [clientX, clientY] = [x as number, y as number];
        document.elementFromPoint(clientX, clientY)?.dispatchEvent(
          new DragEvent(kind as string, {
            bubbles: true,
            cancelable: true,
            dataTransfer: dt,
            clientX,
            clientY,
          }),
        );
      },
      [type, bytes, at.x, at.y, files] as const,
    );
  // A browser says "dragover" again and again while the files are held.
  const hold = (at: { x: number; y: number }, word: string): Promise<void> =>
    expect(async () => {
      await send("dragover", at);
      await expect(line, word).toBeVisible({ timeout: 100 });
    }).toPass({ timeout: 5000 });
  // Which words stand over and under the picture.
  const around = (): Promise<string> =>
    page.evaluate(() => {
      const all: string[] = [];
      window.__satrain?.["doc"]?.tiptap.state.doc.descendants((n) => {
        if (n.type.name === "image") all.push("*");
        else if (n.isTextblock && n.textContent) all.push(n.textContent);
      });
      const i = all.indexOf("*");
      return `${all[i - 1] ?? ""}*${all[i + 1] ?? ""}`;
    });
  const doc = {
    type: "doc",
    content: [
      p("top"),
      bullets(item("one", bullets(item("deep"))), item("two", p("more"), p("last line"))),
      { type: "blockquote", content: [p("quoted"), p("again")] },
      {
        type: "columns",
        content: [
          { type: "column", content: [p("left"), p("under")] },
          { type: "column", content: [p("سطر"), p("آخر")] },
        ],
      },
      p("end"),
    ],
  };
  for (const [word, half, place] of [
    ["one", "lower", "one*deep"], // under its text, before its own list
    ["deep", "upper", "one*deep"],
    ["two", "upper", "deep*two"],
    ["more", "lower", "more*last line"],
    ["last line", "upper", "more*last line"],
    ["quoted", "lower", "quoted*again"],
    ["under", "upper", "left*under"],
    ["سطر", "lower", "سطر*آخر"],
  ] as const) {
    await page.evaluate((json) => window.__satrain?.["doc"]?.setContent(json as never), doc);
    const text = docSurface(page).locator("p", { hasText: new RegExp(`^${word}$`) });
    const b = await text.boundingBox();
    if (!b) throw new Error(word);
    const at = { x: b.x + b.width / 2, y: half === "upper" ? b.y + 3 : b.y + b.height - 3 };
    await hold(at, word);
    const drawn = await line.boundingBox();
    if (!drawn) throw new Error("no line");
    const edge = half === "upper" ? b.y : b.y + b.height;
    expect(Math.abs(drawn.y + 1 - edge), `${word}: the line is at the edge`).toBeLessThan(10);
    expect(drawn.x, word).toBeLessThanOrEqual(b.x + 1);
    await send("drop", at);
    await expect(line, word).toHaveCount(0);
    await expect.poll(around, word).toBe(place);
  }

  // Gone when the files leave the editor; words that are dragged have the browser's own caret.
  const end = await docSurface(page).locator("p", { hasText: /^end$/ }).boundingBox();
  if (!end) throw new Error("end");
  const at = { x: end.x + 20, y: end.y + 4 };
  await hold(at, "end");
  await page.evaluate(() =>
    window.__satrain?.["doc"]?.tiptap.view.dom.dispatchEvent(
      new DragEvent("dragleave", { bubbles: true, clientX: 2, clientY: 2 }),
    ),
  );
  await expect(line).toHaveCount(0);
  await send("dragover", at, false);
  await page.waitForTimeout(100);
  await expect(line).toHaveCount(0);
});
