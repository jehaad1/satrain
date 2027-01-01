// @vitest-environment jsdom
import { build } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { type Client, client, sleep } from "./helpers.ts";
import { allLeave, atOnce, caret, joins, lines, p, type } from "./together.ts";

vi.setConfig({ testTimeout: 40_000 });
afterEach(() => allLeave());

/** Ada wrote while Bob could not. Then he can, writes a letter, and her words are still there for both. */
async function staysWhole(all: readonly Client[], open: (bob: Client) => void): Promise<void> {
  const [ada, bob] = all as [Client, Client];
  expect(lines(bob)).toEqual(["NEWS hello", "end"]);
  open(bob);
  caret(bob, "end", 3);
  type(bob, "!");
  await sleep(20);
  expect(lines(ada)).toEqual(["NEWS hello", "end!"]);
}
const news = (c: Client): void => {
  caret(c, "hello");
  type(c, "NEWS ");
};

describe("EC-SYN-82 whoever may not write still sees what the others write", () => {
  for (const mode of ["readOnly", "commentOnly", "checkOnly", "locked"] as const)
    it(`a page that is ${mode}`, async () => {
      const all = await atOnce(["hello", "end"], news, (c) => c.editor.setMode(mode));
      await staysWhole(all, (bob) => bob.editor.setMode("edit"));
    });

  it("a page with a locked block", async () => {
    const all = await atOnce(["hello", "end"], news, (c) => {
      const { view, state } = c.editor.tiptap;
      view.dispatch(state.tr.setNodeAttribute(0, "locked", true));
    });
    expect(lines(all[1] as Client)).toEqual(["NEWS hello", "end"]);
  });

  it("a page that is as long as it may be", async () => {
    const content = () => build.doc(p("hello"), p("end"));
    const ada = client({ seed: { creator: true, content } });
    const bob = client({ doc: ada.doc, limits: { maxBlocks: 2, maxCharacters: 9 } });
    joins(ada, bob);
    await sleep(10);
    news(ada);
    ada.editor.tiptap.commands.splitBlock();
    await sleep(20);
    expect(lines(bob)).toEqual(lines(ada));
    expect(lines(bob)).toHaveLength(3);
  });

  it("and writes nothing itself, also where something is to be put right", async () => {
    const all = await atOnce(
      ["hello", "end"],
      () => undefined,
      (c) => c.editor.setMode("readOnly"),
    );
    const [ada, bob] = all as [Client, Client];
    const eve = new Y.Doc();
    Y.applyUpdate(eve, Y.encodeStateAsUpdate(ada.doc));
    const place = [...ada.doc.share].find(([, v]) => v instanceof Y.XmlFragment)?.[0] ?? "";
    // A list without an item in it, and a block no version knows.
    const odd = ["bulletList", "nobodyKnows"].map((name) => new Y.XmlElement(name));
    odd[1]?.insert(0, [new Y.XmlText("words in it")]);
    eve.getXmlFragment(place).insert(1, odd);
    const wrote: unknown[] = [];
    bob.doc.on("update", (_u: Uint8Array, origin: unknown) => {
      if (origin !== "remote") wrote.push(origin);
    });
    Y.applyUpdate(bob.doc, Y.encodeStateAsUpdate(eve), "remote");
    expect(lines(bob)).toContain("words in it");
    bob.editor.selection.set(3);
    await sleep(1000);
    bob.editor.selection.set(2);
    expect(wrote).toEqual([]);
  });
});
