// @vitest-environment jsdom
import { build, isBlockId, type JSONObject } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { bridge, type Client, client } from "./helpers.ts";

const people: Client[] = [];
afterEach(() => {
  for (const c of people.splice(0)) c.editor.destroy();
  document.body.replaceChildren();
});
const json = (c: Client): string => JSON.stringify(c.editor.getJSON({ compact: false }));
const n = (type: string, ...content: JSONObject[]): JSONObject => ({ type, content });
const p = (words: string): JSONObject => build.p(build.text(words));
const idsOf = (c: Client): string[] =>
  [...json(c).matchAll(/"id":"([^"]+)"/g)].map((match) => match[1] ?? "");
const times = (text: string, words: string): number => text.split(words).length - 1;
/** With so much on them the lines around it stay, and it is the block that is written again at its new place. */
const heavy = (words: string): JSONObject => p(words + " and more words".repeat(60));

/** Several people on one page who, for now, do not hear of each other and do not know that the others are there. */
async function apart(count: number, content: () => JSONObject) {
  const all = [client({ seed: { creator: true, content } })];
  while (all.length < count) all.push(client());
  people.push(...all);
  const [first] = all;
  if (!first) throw new Error("nobody");
  for (const { doc } of all.slice(1))
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(first.doc), "remote");
  const net = { partitioned: true };
  const link = bridge(
    all.map((c) => c.doc),
    () => 0.5,
    net,
    false,
  );
  return {
    all,
    /** They hear all there is to hear, and are alone again. */
    async meet() {
      await link.drain();
      net.partitioned = true;
    },
  };
}

describe("EC-SYN-07 · each gives the double id its new name before hearing of the others", () => {
  const twice: Readonly<Record<string, (words: string) => Y.XmlElement>> = {
    list: (words) => element("bulletList", "LISTLISTLIST", item(words)),
    quote: (words) => element("blockquote", "QUOTEQUOTEQU", line(words)),
    toggle: (words) =>
      element(
        "toggle",
        "TOGGLETOGGLE",
        element("toggleSummary", null, new Y.XmlText(words)),
        element("toggleContent", null, line(`${words} inside`)),
      ),
    table: (words) =>
      element(
        "table",
        "TABLETABLETA",
        element("tableRow", null, element("tableCell", null, line(words))),
      ),
    "block with an id that is none": (words) => element("blockquote", "x", line(words)),
  };
  const element = (
    name: string,
    id: string | null,
    ...inside: (Y.XmlElement | Y.XmlText)[]
  ): Y.XmlElement => {
    const made = new Y.XmlElement(name);
    if (id !== null) made.setAttribute("id", id);
    made.push(inside);
    return made;
  };
  const line = (words: string): Y.XmlElement =>
    element("paragraph", "LINELINELINE", new Y.XmlText(words));
  const item = (words: string): Y.XmlElement => element("listItem", "ITEMITEMITEM", line(words));

  it.each(Object.keys(twice))("two different ones, a %s: both are there once", async (kind) => {
    const { all, meet } = await apart(3, () => build.doc(p("seed")));
    const others = new Y.Doc();
    for (const { doc } of all.slice(0, 1)) Y.applyUpdate(others, Y.encodeStateAsUpdate(doc));
    const make = twice[kind];
    if (!make) throw new Error(kind);
    others.getXmlFragment("satrain").push([make("alpha"), make("omega")]);
    for (const { doc } of all) Y.applyUpdate(doc, Y.encodeStateAsUpdate(others), "remote");
    await vi.waitFor(
      () => {
        for (const c of all) expect(new Set(idsOf(c)).size).toBe(idsOf(c).length);
      },
      { timeout: 6000 },
    );
    await meet();
    await vi.waitFor(() => {
      for (const c of all) expect(json(c)).toBe(json(all[0] as Client));
    });
    const inIt = kind === "toggle" ? 2 : 1;
    for (const words of ["alpha", "omega"])
      expect(times(all[0]?.editor.getText() ?? "", words)).toBe(inIt);
    expect(new Set(idsOf(all[0] as Client)).size).toBe(idsOf(all[0] as Client).length);
  });
});

describe("EC-SYN-58 · two people move the same block to two places at once", () => {
  const words = "the words that are in it";
  const blocks: Readonly<Record<string, JSONObject>> = {
    paragraph: p(words),
    bulletList: n("bulletList", n("listItem", p(words)), n("listItem", p("second"))),
    toggle: n(
      "toggle",
      n("toggleSummary", build.text("title")),
      n("toggleContent", p(words), p("second")),
    ),
    callout: n("callout", p(words), p("second")),
    columns: n("columns", n("column", p(words)), n("column", p("second"))),
    table: n("table", n("tableRow", n("tableCell", p(words)), n("tableCell", p("second")))),
  };

  it.each(Object.keys(blocks))(
    "a %s is there once, with what both wrote in it, also when both put it right",
    async (kind) => {
      const block = blocks[kind];
      if (!block) throw new Error(kind);
      const { all, meet } = await apart(2, () =>
        build.doc(heavy("above"), block, heavy("below"), heavy("end")),
      );
      const [ada, bob] = all as [Client, Client];
      const [above, moved, , end] = ada.editor.tiptap.state.doc.children
        .map((one): unknown => one.attrs["id"])
        .filter(isBlockId);
      if (!above || !moved || !end) throw new Error("four blocks");
      ada.editor.blocks.move(moved, { before: above });
      bob.editor.blocks.move(moved, { after: end });
      const write = (c: Client, more: string): void => {
        let at = 0;
        c.editor.tiptap.state.doc.descendants((node, pos) => {
          if (node.isTextblock && node.textContent === words) at = pos + 1 + node.content.size;
        });
        c.editor.tiptap.commands.insertContentAt(at, more);
      };
      write(ada, " AAAA");
      write(bob, " BBBB");
      await meet();
      const count = (c: Client): number =>
        c.editor.tiptap.state.doc.children.filter((one) => one.type.name === kind).length;
      // Both see it twice, and both make one of it before they hear of each other again.
      for (const c of [ada, bob]) expect(times(c.editor.getText(), words)).toBe(2);
      await vi.waitFor(
        () => {
          for (const c of [ada, bob]) expect(times(c.editor.getText(), words)).toBe(1);
        },
        { timeout: 6000 },
      );
      await meet();
      await vi.waitFor(() => expect(json(ada)).toBe(json(bob)));
      const text = ada.editor.getText();
      const parts = [words, "AAAA", "BBBB", "above", "below", "end"];
      if (kind !== "paragraph") parts.push("second");
      if (kind === "toggle") parts.push("title");
      for (const part of parts) expect([part, times(text, part)]).toEqual([part, 1]);
      if (kind !== "paragraph") expect(count(ada)).toBe(1);
    },
  );

  it("somebody who writes in one of the two before that does not make it a block of its own", async () => {
    const { all, meet } = await apart(2, () =>
      build.doc(heavy("above"), p(words), heavy("below"), heavy("end")),
    );
    const [ada, bob] = all as [Client, Client];
    const [above, moved, , end] = ada.editor.blocks.list().map((one) => one.id);
    if (!above || !moved || !end) throw new Error("four blocks");
    ada.editor.blocks.move(moved, { before: above });
    bob.editor.blocks.move(moved, { after: end });
    await meet();
    const places: number[] = [];
    ada.editor.tiptap.state.doc.descendants((node, pos) => {
      if (node.isTextblock && node.textContent === words) places.push(pos + 1 + node.content.size);
    });
    expect(places).toHaveLength(2);
    for (const at of places.reverse()) ada.editor.tiptap.commands.insertContentAt(at, " CCCC");
    await vi.waitFor(
      () => {
        for (const c of [ada, bob]) expect(times(c.editor.getText(), words)).toBe(1);
      },
      { timeout: 6000 },
    );
    await meet();
    await vi.waitFor(() => expect(json(ada)).toBe(json(bob)));
    expect(ada.editor.getText()).toContain("CCCC");
  });
});

describe("EC-UND-21 · an undo while a block is there twice", () => {
  it.each(["undo", "redo"] as const)("my %s keeps what he wrote in his copy", async (name) => {
    const { all, meet } = await apart(2, () => build.doc(heavy("one"), p("above"), heavy("three")));
    const [a, b] = all.map((c) => c.editor);
    if (!a || !b) throw new Error("two people expected");
    const id = a.blocks.list()[1]?.id;
    const last = a.blocks.list()[2]?.id;
    const first = a.blocks.list()[0]?.id;
    if (!id || !last || !first) throw new Error("three blocks expected");
    const toTasks = (): void => {
      a.tiptap.state.doc.descendants((node, pos) => {
        if (node.attrs["id"] === id) a.selection.set(pos + 1);
      });
      a.commands.toggleTaskList();
    };
    toTasks();
    if (name === "redo") {
      a.commands.undo();
      await meet();
      a.commands.redo();
    }
    b.blocks.move(id, { after: last });
    b.tiptap.state.doc.descendants((node, pos) => {
      if (node.attrs["id"] === id) b.selection.set(pos + 1 + node.content.size);
    });
    for (const letter of "BOB") b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(letter));
    await meet();
    expect(times(a.getText(), "above")).toBe(2);
    // At once, before the turn of the repair.
    a.commands.undo();
    if (name === "redo") a.commands.redo();
    await vi.waitFor(
      async () => {
        await meet();
        expect(JSON.stringify(b.getJSON())).toBe(JSON.stringify(a.getJSON()));
      },
      { timeout: 4000 },
    );
    expect(times(a.getText(), "BOB")).toBe(1);
    expect(times(a.getText(), "above")).toBe(1);
  });
});

describe("EC-UND-22 · an undo of what is a block of its own by now", () => {
  // Whose copy stands first goes by the numbers of the two.
  it.each([
    [1, 2],
    [2, 1],
  ])("my undo of the toggle keeps what he wrote in its title (%i, %i)", async (...numbers) => {
    const { all, meet } = await apart(2, () => build.doc(p("one"), p("last words")));
    all.forEach(({ doc }, i) => {
      doc.clientID = numbers[i] ?? 0;
    });
    const [a, b] = all.map((c) => c.editor);
    if (!a || !b) throw new Error("two people expected");
    const id = a.blocks.list()[1]?.id;
    const behind = (e: typeof a, words: string, inside: string): void =>
      e.tiptap.state.doc.descendants((node, pos, parent) => {
        const holder = [node.type.name, parent?.type.name];
        if (node.isTextblock && node.textContent === words && holder.includes(inside))
          e.selection.set(pos + 1 + 4);
      });
    behind(b, "last words", "paragraph");
    b.commands.toggleBlockquote();
    behind(a, "last words", "paragraph");
    a.commands.insertToggle();
    expect(a.blocks.list({ depth: 0 })[1]?.id).toBe(id);
    await meet();
    behind(b, "last words", "toggleSummary");
    for (const letter of "BOB") b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(letter));
    // His copy becomes a line of its own.
    b.commands.redo();
    await meet();
    a.commands.undo();
    expect(times(a.getText(), "BOB")).toBe(1);
    await vi.waitFor(
      async () => {
        await meet();
        expect(JSON.stringify(b.getJSON())).toBe(JSON.stringify(a.getJSON()));
      },
      { timeout: 4000 },
    );
    expect(times(a.getText(), "BOB")).toBe(1);
  });
});
