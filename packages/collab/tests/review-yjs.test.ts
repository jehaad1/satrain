// @vitest-environment jsdom
import { type BlockId, build, type JSONObject } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { type Client, client } from "./helpers.ts";
import { world } from "./rooms.ts";
import { allLeave, joins, lines, type } from "./together.ts";

let w: ReturnType<typeof world> | null = null;
afterEach(async () => {
  allLeave();
  await w?.end();
  w = null;
});

/** The heaviest block of these pages: when two change places, the other one is written again. */
const LONG = "a long line that stays where it is because it is the longest one here";
const p = (words: string): JSONObject => build.p(build.text(words));
const sleep = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

/** Editors on one page, with nothing between them: a test says who hears what, and when. */
function people(count: number, ...page: readonly JSONObject[]): readonly Client[] {
  const first = client({ seed: { creator: true, content: () => build.doc(...page) } });
  const all = [first];
  for (let i = 1; i < count; i++) {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(first.doc), "remote");
    all.push(client({ doc }));
  }
  joins(...all);
  return all;
}
/** All that `to` lacks, as one update: so it comes after a time without a connection. */
const hears = (to: Client, from: Client): void =>
  Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc, Y.encodeStateVector(to.doc)), "remote");
async function meet(...all: readonly Client[]): Promise<void> {
  for (let round = 0; round < 4; round++) {
    for (const to of all) for (const from of all) if (to !== from) hears(to, from);
    await sleep(120);
  }
  for (const one of all)
    expect(JSON.stringify(one.editor.getJSON())).toBe(JSON.stringify(all[0]?.editor.getJSON()));
}

type Editor = Client["editor"];
function behind(e: Editor, words: string): void {
  let at = -1;
  e.tiptap.state.doc.descendants((node, pos) => {
    const i = node.isTextblock ? node.textContent.indexOf(words) : -1;
    if (i >= 0 && at < 0) at = pos + 1 + i + words.length;
  });
  expect(at, `"${words}" is on the page`).toBeGreaterThan(0);
  e.selection.set(at);
}
const blockWith = (e: Editor, words: string): BlockId => {
  const block = e.blocks.list().find(({ text }) => text.includes(words));
  if (!block) throw new Error(`no block says "${words}"`);
  return block.id;
};
const writes = (e: Editor, words: string): void => {
  for (const letter of words) e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(letter));
};
const newLine = (c: Client, after: string, words: string): void => {
  behind(c.editor, after);
  c.editor.tiptap.commands.splitBlock();
  type(c, words);
};
const count = (e: Editor, kind: string): number => {
  let found = 0;
  e.tiptap.state.doc.descendants((node) => {
    if (node.type.name === kind) found++;
  });
  return found;
};

const HERS = "Ada wrote this whole line";

describe("review: what somebody deleted while its writer was away (Yjs)", () => {
  it("stays away when the same person deleted something else after it", async () => {
    const [ada, bob] = people(2, p(LONG), p("end")) as [Client, Client]; // as-ok: two were asked for
    newLine(ada, LONG, HERS);
    await meet(ada, bob);
    newLine(bob, "end", "his own");
    await meet(ada, bob);
    bob.editor.blocks.remove(blockWith(bob.editor, HERS));
    bob.editor.blocks.remove(blockWith(bob.editor, "his own"));
    await meet(ada, bob);
    expect(lines(ada)).toEqual([LONG, "end"]);
  });

  it("stays away when somebody else deleted something of theirs", async () => {
    const [ada, bob, cem] = people(3, p(LONG), p("end")) as [Client, Client, Client]; // as-ok: three were asked for
    newLine(ada, LONG, HERS);
    await meet(ada, bob, cem);
    newLine(cem, "end", "a line of Cem");
    await meet(ada, bob, cem);
    bob.editor.blocks.remove(blockWith(bob.editor, HERS));
    cem.editor.blocks.remove(blockWith(cem.editor, "a line of Cem"));
    hears(cem, bob);
    hears(bob, cem);
    await meet(ada, bob, cem);
    expect(lines(ada)).toEqual([LONG, "end"]);
  });

  it("stays away in a room, when the connection of the writer was off for a moment", async () => {
    w = world();
    const ada = w.join("ada", { content: build.doc(p(LONG), p("end")) }).editor;
    const bob = w.join("bob").editor;
    const texts = (e: Editor): string[] => e.blocks.list().map(({ text }) => text);
    await vi.waitFor(() => expect(texts(bob)).toEqual([LONG, "end"]), 5000);
    behind(ada, LONG);
    ada.tiptap.commands.splitBlock();
    writes(ada, HERS);
    await vi.waitFor(() => expect(texts(bob)).toContain(HERS), 5000);
    behind(bob, "end");
    bob.tiptap.commands.splitBlock();
    writes(bob, "his own");
    await vi.waitFor(() => expect(texts(ada)).toContain("his own"), 5000);
    w.cut("ada");
    bob.blocks.remove(blockWith(bob, HERS));
    bob.blocks.remove(blockWith(bob, "his own"));
    await sleep(100);
    w.back("ada");
    await vi.waitFor(() => expect(texts(ada)).not.toContain("his own"), 5000);
    await sleep(300);
    expect(texts(bob)).toEqual([LONG, "end"]);
    expect(texts(ada)).toEqual([LONG, "end"]);
  });

  it("control: one delete alone stays away", async () => {
    const [ada, bob] = people(2, p(LONG), p("end")) as [Client, Client]; // as-ok: two were asked for
    newLine(ada, LONG, HERS);
    await meet(ada, bob);
    bob.editor.blocks.remove(blockWith(bob.editor, HERS));
    await meet(ada, bob);
    expect(lines(ada)).toEqual([LONG, "end"]);
  });
});

describe("review: words in a line somebody moved without having seen them (Yjs)", () => {
  const moved = (): readonly [Client, Client] => {
    const [ada, bob] = people(2, p(LONG), p("two"), p("three"), p("end")) as [Client, Client]; // as-ok: two were asked for
    behind(ada.editor, "two");
    type(ada, " and what Ada has just written");
    bob.editor.blocks.move(blockWith(bob.editor, "two"), { startOf: "doc" });
    hears(bob, ada);
    return [ada, bob];
  };

  it("stay when the mover hears of them and then deletes another line of the same writer", async () => {
    const [ada, bob] = moved();
    bob.editor.blocks.remove(blockWith(bob.editor, "three"));
    await meet(ada, bob);
    expect(lines(ada)).toEqual(["two and what Ada has just written", LONG, "end"]);
  });

  it("control: stay when the mover does nothing more", async () => {
    const [ada, bob] = moved();
    await meet(ada, bob);
    expect(lines(ada)).toEqual(["two and what Ada has just written", LONG, "three", "end"]);
  });
});

describe("review: what is no letter, put in a block that somebody else moves or converts (Yjs)", () => {
  const INLINE: Readonly<Record<string, JSONObject>> = {
    hardBreak: { type: "hardBreak" },
    mention: { type: "mention", attrs: { id: "u1", label: "Sara" } },
  };
  for (const [kind, node] of Object.entries(INLINE))
    for (const how of ["moves", "converts"] as const)
      it(`a ${kind} stays when somebody ${how} the line`, async () => {
        const [ada, bob] = people(2, p(LONG), p("two"), p("end")) as [Client, Client]; // as-ok: two were asked for
        behind(ada.editor, "two");
        type(ada, " X");
        ada.editor.tiptap.commands.insertContent(node);
        type(ada, "Y");
        expect(count(ada.editor, kind)).toBe(1);
        if (how === "moves")
          bob.editor.blocks.move(blockWith(bob.editor, "two"), { startOf: "doc" });
        else {
          behind(bob.editor, "two");
          bob.editor.commands.setHeading({ level: 2 });
        }
        await meet(ada, bob);
        expect(ada.editor.getText().replace(/[^A-Z]/g, "")).toContain("X");
        expect(count(ada.editor, kind)).toBe(1);
      });

  for (const kind of ["divider", "image"])
    for (const holder of ["bulletList", "callout"])
      it(`a ${kind} put into a ${holder} stays when somebody moves that`, async () => {
        const inside = p("inside");
        const block =
          holder === "callout"
            ? build.node("callout", {}, inside)
            : build.node("bulletList", {}, build.node("listItem", {}, inside));
        const [ada, bob] = people(2, p(LONG), block, p("end")) as [Client, Client]; // as-ok: two were asked for
        behind(ada.editor, "inside");
        const { state, view } = ada.editor.tiptap;
        const made = state.schema.nodes[kind]?.create(
          kind === "image" ? { src: "https://example.com/a.png" } : null,
        );
        if (!made) throw new Error(`no ${kind}`);
        view.dispatch(state.tr.insert(state.selection.$from.after(), made));
        expect(count(ada.editor, kind)).toBe(1);
        const page = bob.editor.tiptap.state;
        const from = page.doc.child(0).nodeSize;
        const it = page.doc.child(1);
        bob.editor.tiptap.view.dispatch(page.tr.delete(from, from + it.nodeSize).insert(0, it));
        await meet(ada, bob);
        expect(count(ada.editor, kind)).toBe(1);
      });

  for (const [name, mark, attrs] of [
    ["bold", "bold", {}],
    ["link", "link", { href: "https://example.com/" }],
  ] as const)
    it(`a ${name} put on words stays when somebody moves the line`, async () => {
      const [ada, bob] = people(2, p(LONG), p("two words"), p("end")) as [Client, Client]; // as-ok: two were asked for
      behind(ada.editor, "two words");
      const to = ada.editor.tiptap.state.selection.from;
      ada.editor.selection.set(to - 5, to);
      ada.editor.tiptap.commands.setMark(mark, attrs);
      expect(String(ada.editor.tiptap.state.doc)).toContain(`${mark}("words")`);
      bob.editor.blocks.move(blockWith(bob.editor, "two words"), { startOf: "doc" });
      await meet(ada, bob);
      expect(String(ada.editor.tiptap.state.doc)).toContain(`${mark}("words")`);
    });
});
