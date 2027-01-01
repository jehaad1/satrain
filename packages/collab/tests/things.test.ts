// @vitest-environment jsdom
import { type BlockId, build, type JSONObject } from "@satrain/core";
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { type Client, client } from "./helpers.ts";
import { allLeave, joins, lines, type } from "./together.ts";

afterEach(allLeave);

const LONG = "a long line that stays where it is because it is the longest one here";
const p = (words: string): JSONObject => build.p(build.text(words));
const mention = (id: string, label: string): JSONObject => ({
  type: "mention",
  attrs: { id, label },
});

/** Two editors on one page, with nothing between them. */
function two(...page: readonly JSONObject[]): readonly [Client, Client] {
  const ada = client({ seed: { creator: true, content: () => build.doc(...page) } });
  const doc = new Y.Doc();
  Y.applyUpdate(doc, Y.encodeStateAsUpdate(ada.doc), "remote");
  const bob = client({ doc });
  joins(ada, bob);
  return [ada, bob];
}
async function meet(...all: readonly Client[]): Promise<void> {
  for (let round = 0; round < 4; round++) {
    for (const to of all)
      for (const from of all)
        if (to !== from)
          Y.applyUpdate(
            to.doc,
            Y.encodeStateAsUpdate(from.doc, Y.encodeStateVector(to.doc)),
            "remote",
          );
    await new Promise((done) => setTimeout(done, 100));
  }
  for (const one of all)
    expect(JSON.stringify(one.editor.getJSON())).toBe(JSON.stringify(all[0]?.editor.getJSON()));
}

type Editor = Client["editor"];
function find(e: Editor, words: string): number {
  let at = -1;
  e.tiptap.state.doc.descendants((node, pos) => {
    const i = node.isTextblock ? node.textContent.indexOf(words) : -1;
    if (i >= 0 && at < 0) at = pos + 1 + i;
  });
  return at;
}
const blockAt = (e: Editor, n: number): BlockId =>
  e.tiptap.state.doc.child(n).attrs["id"] as BlockId; // as-ok: every block has one
/** What is in each line, a mention as `@name`. */
const read = ({ editor }: Client): string[] => {
  const out: string[] = [];
  editor.tiptap.state.doc.descendants((node) => {
    if (!node.isTextblock) return;
    let line = "";
    node.forEach((one) => {
      line += one.isText ? one.text : one.type.name === "mention" ? `@${one.attrs["label"]}` : "*";
    });
    out.push(line);
  });
  return out;
};
const count = ({ editor }: Client, kind: string): number => {
  let found = 0;
  editor.tiptap.state.doc.descendants((node) => {
    if (node.type.name === kind) found++;
  });
  return found;
};

describe("EC-SYN-80 · what is no letter stays when its block is written again (Yjs)", () => {
  it("words behind a mention stay behind it, and those before it before it", async () => {
    const [ada, bob] = two(
      p(LONG),
      build.p(build.text("ask "), mention("u1", "Sara"), build.text(" today")),
      p("end"),
    );
    const { state } = ada.editor.tiptap;
    const line = state.doc.child(0).nodeSize + 1;
    ada.editor.selection.set(line + state.doc.child(1).content.size);
    type(ada, " please");
    ada.editor.selection.set(line + 3);
    type(ada, " also");
    bob.editor.blocks.move(blockAt(bob.editor, 1), { startOf: "doc" });
    await meet(ada, bob);
    expect(read(ada)).toEqual(["ask also @Sara today please", LONG, "end"]);
  });

  it("words beside a mention that is alone in its line go into the line, not into the mention", async () => {
    const [ada, bob] = two(p(LONG), build.p(mention("u1", "Sara")), p("end"));
    const { state } = ada.editor.tiptap;
    ada.editor.selection.set(state.doc.child(0).nodeSize + 2);
    type(ada, " hi");
    bob.editor.blocks.move(blockAt(bob.editor, 1), { startOf: "doc" });
    await meet(ada, bob);
    expect(read(ada)).toEqual(["@Sara hi", LONG, "end"]);
  });

  it("a mention put into the middle of words stands there", async () => {
    const [ada, bob] = two(p(LONG), p("one two three"), p("end"));
    ada.editor.selection.set(find(ada.editor, "two"));
    ada.editor.tiptap.commands.insertContent(mention("u1", "Sara"));
    bob.editor.blocks.move(blockAt(bob.editor, 1), { startOf: "doc" });
    await meet(ada, bob);
    expect(read(ada).join("|").replaceAll(" ", "")).toBe(
      `one@Saratwothree|${LONG.replaceAll(" ", "")}|end`,
    );
  });

  it("a person who is mentioned twice stays mentioned where only the other one was taken away", async () => {
    const [ada, bob] = two(
      build.p(build.text("a "), mention("u1", "Sara"), build.text(" b")),
      p(LONG),
      build.p(build.text("c "), mention("u1", "Sara"), build.text(" d")),
      build.p(build.text("e "), mention("u1", "Sara"), build.text(" f")),
    );
    ada.editor.tiptap.commands.deleteRange({ from: 3, to: 4 });
    // Both move one block at the same moment: then copies of one block are looked for.
    ada.editor.blocks.move(blockAt(ada.editor, 2), { startOf: "doc" });
    bob.editor.blocks.move(blockAt(bob.editor, 2), { startOf: "doc" });
    await meet(ada, bob);
    expect(count(ada, "mention")).toBe(2);
    expect(read(ada).filter((line) => line.includes("@Sara"))).toHaveLength(2);
  });

  it("a picture put into a list that both move is there once", async () => {
    const list = build.node("bulletList", {}, build.node("listItem", {}, p("inside")));
    const [ada, bob] = two(p(LONG), list, p("end"));
    const { state, view } = ada.editor.tiptap;
    const image = state.schema.nodes["image"]?.create({ src: "https://example.com/a.png" });
    if (!image) throw new Error("no image");
    view.dispatch(state.tr.insert(find(ada.editor, "inside") + 7, image));
    for (const { editor } of [ada, bob]) {
      const page = editor.tiptap.state;
      const from = page.doc.child(0).nodeSize;
      const own = page.doc.child(1);
      editor.tiptap.view.dispatch(page.tr.delete(from, from + own.nodeSize).insert(0, own));
    }
    await meet(ada, bob);
    expect(count(ada, "image")).toBe(1);
    expect(lines(ada).filter((line) => line === "inside")).toHaveLength(1);
  });

  it("a line that becomes code takes the words in bold without the bold", async () => {
    const [ada, bob] = two(p(LONG), p("first two"), p("end"));
    const at = find(ada.editor, "two");
    ada.editor.selection.set(at, at + 3);
    ada.editor.commands.toggleBold();
    bob.editor.selection.set(find(bob.editor, "first"));
    bob.editor.commands.setCodeBlock();
    await meet(ada, bob);
    expect(read(ada)).toEqual([LONG, "first two", "end"]);
    expect(ada.editor.tiptap.state.doc.child(1).type.name).toBe("codeBlock");
  });
});

describe("EC-SYN-81 · many deletes that come at once (Yjs)", () => {
  // Deletes with nothing heard in between share a note, sixteen lines in each; else each has its own, 32 at most.
  for (const [hears, count] of [
    ["", 3],
    [", and heard something of others before each", 32],
  ] as const)
    it(`forty lines that somebody deleted one by one${hears} stay away`, async () => {
      const page = Array.from({ length: 40 }, (_, i) => p(`line number ${i} of the page`));
      const [ada, bob] = two(p(LONG), ...page, p("end"));
      // Each line has letters of hers, and he has seen them.
      for (let i = 0; i < 40; i++) {
        ada.editor.selection.set(find(ada.editor, `line number ${i} of the page`));
        type(ada, `Ada wrote the words ${i} `);
      }
      await meet(ada, bob);
      const cem = new Y.Doc();
      for (let i = 0; i < 40; i++) {
        cem.getMap("other").set("n", i);
        if (hears) Y.applyUpdate(bob.doc, Y.encodeStateAsUpdate(cem), "remote");
        bob.editor.blocks.remove(blockAt(bob.editor, 1));
      }
      await meet(ada, bob);
      expect(lines(ada)).toEqual([LONG, "end"]);
      const notes = [...ada.doc.getMap("satrain-meta").keys()].filter((key) =>
        key.startsWith(`went:${bob.doc.clientID}`),
      );
      expect(notes).toHaveLength(count);
    }, 20_000);
});
