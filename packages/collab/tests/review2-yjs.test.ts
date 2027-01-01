// @vitest-environment jsdom
import { build, type JSONObject, type SatrainEditor } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { type Client, client, sleep } from "./helpers.ts";
import { world } from "./rooms.ts";
import { allLeave, idOf, joins, lines, p, type } from "./together.ts";

vi.setConfig({ testTimeout: 40_000 });
afterEach(() => allLeave());

const caretAfter = (e: SatrainEditor, words: string): void => {
  e.tiptap.state.doc.descendants((n, pos) => {
    if (n.isTextblock && n.textContent.includes(words))
      e.selection.set(pos + 1 + n.textContent.indexOf(words) + words.length);
  });
};
const mentions = (e: SatrainEditor): number => {
  let count = 0;
  e.tiptap.state.doc.descendants((n) => {
    if (n.type.name === "mention") count += 1;
  });
  return count;
};
const hears = (to: Client, from: Client): void =>
  Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc, Y.encodeStateVector(to.doc)), "remote");

describe("EC-SYN-80 a line becomes code while somebody mentions a person in it", () => {
  it("the mention is there at most once and no word is doubled", async () => {
    const content = (): JSONObject => build.doc(p("the target line"), p("last line of all"));
    const ada = client({ seed: { creator: true, content } });
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(ada.doc), "remote");
    const bob = client({ doc });
    joins(ada, bob);
    caretAfter(ada.editor, "the target");
    type(ada, " zebraquagga");
    ada.editor.tiptap.commands.insertContent({
      type: "mention",
      attrs: { label: "Sara", kind: "user", targetId: "7" },
    });
    bob.editor.blocks.turnInto(idOf(bob, "the target line"), "codeBlock");
    for (let round = 0; round < 3; round++) {
      hears(ada, bob);
      hears(bob, ada);
      await sleep(15);
    }
    const page = lines(ada).join("|");
    expect(page.split("zebraquagga").length - 1, page).toBe(1);
    expect(page.split(" line").length - 1, page).toBe(2);
    expect(mentions(ada.editor), page).toBeLessThanOrEqual(1);
  });
});

describe("EC-SYN-81 the one who deleted a paragraph has left", () => {
  it("it stays away when its writer comes back after somebody else deleted something", async () => {
    const w = world();
    try {
      const make = (who: string, content?: JSONObject): SatrainEditor =>
        w.join(who, content ? { content } : {}).editor;
      const says = (e: SatrainEditor): string => e.getText();
      const enter = (e: SatrainEditor, after: string, words: string): void => {
        caretAfter(e, after);
        e.tiptap.commands.splitBlock();
        for (const c of words) e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(c));
      };
      const remove = (e: SatrainEditor, words: string): void => {
        const block = e.blocks.list().find((b) => b.text === words);
        if (!block) throw new Error(`no block "${words}"`);
        e.blocks.remove(block.id);
      };
      const wait = { timeout: 10_000 };
      const ada = make("ada", build.doc(p("a long line that stays where it is"), p("the end")));
      await vi.waitFor(() => expect(says(ada)).toContain("the end"), wait);
      const [bob, cem] = [make("bob"), make("cem")];
      await vi.waitFor(
        () => expect([says(cem), says(bob)].every((t) => t.includes("the end"))).toBe(true),
        wait,
      );
      enter(ada, "stays where it is", "Ada wrote this whole line");
      enter(cem, "the end", "a line of Cem");
      for (const e of [ada, bob, cem])
        await vi.waitFor(() => {
          expect(says(e)).toContain("Ada wrote this whole line");
          expect(says(e)).toContain("a line of Cem");
        }, wait);
      await sleep(50);

      w.cut("ada");
      remove(bob, "Ada wrote this whole line");
      await vi.waitFor(() => expect(says(cem)).not.toContain("Ada wrote"), wait);
      await sleep(50);
      bob.destroy();
      await sleep(50);
      remove(cem, "a line of Cem");
      await sleep(50);
      w.back("ada");
      await vi.waitFor(() => expect(says(ada)).not.toContain("a line of Cem"), wait);
      await sleep(100);

      expect([says(ada), says(cem)].join("|")).not.toContain("Ada wrote");
    } finally {
      await w.end();
    }
  });
});

describe("EC-SYN-81 many deletes at once", () => {
  const page = ["a long line that stays where it is", "her line", "other of hers", "the end"];
  for (const deletes of [20, 45])
    it(`words nobody saw stay when their line moved before ${deletes} deletes`, async () => {
      const ada = client({ seed: { creator: true, content: () => build.doc(...page.map(p)) } });
      const doc = new Y.Doc();
      for (let i = 0; i < deletes; i++) {
        caretAfter(ada.editor, "other of hers");
        ada.editor.tiptap.commands.splitBlock();
        type(ada, `ada${i};`);
      }
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(ada.doc), "remote");
      const bob = client({ doc });
      joins(ada, bob);
      caretAfter(ada.editor, "her line");
      type(ada, " and more than twelve new words");
      bob.editor.blocks.move([idOf(bob, "her line")], { after: idOf(bob, "the end") });
      hears(bob, ada);
      await sleep(20);
      for (let i = 0; i < deletes; i++) bob.editor.blocks.remove(idOf(bob, `ada${i};`));
      for (let round = 0; round < 4; round++) {
        hears(ada, bob);
        hears(bob, ada);
        await sleep(20);
      }
      expect(lines(ada).join("|")).toContain("and more than twelve new words");
    });
});
