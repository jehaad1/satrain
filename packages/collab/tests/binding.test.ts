// @vitest-environment jsdom
import { build, type SatrainEditor } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { world } from "./rooms.ts";

let w: ReturnType<typeof world>;
afterEach(() => w?.end());
const { doc, h, p, text } = build;
const until = (check: () => void): Promise<void> => vi.waitFor(check, { timeout: 6000 });
const page = (n: number) =>
  doc(h(1, text("Plan")), ...Array.from({ length: n }, (_, i) => p(text(`line ${i}`))));
const two = async (content = page(6)) => {
  w = world();
  const a = w.join("ada", { content });
  const b = w.join("bob");
  await until(() => expect(b.editor.blocks.list().length).toBeGreaterThan(1));
  return { a: a.editor, b: b.editor, sync: [a.sync, b.sync] as const };
};
const at = (e: SatrainEditor, words: string): number => {
  let found = -1;
  e.tiptap.state.doc.descendants((n, pos) => {
    if (n.isText && n.text?.includes(words)) found = pos + n.text.indexOf(words);
  });
  return found;
};
const write = (e: SatrainEditor, words: string, more: string): void => {
  e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(more, at(e, words) + words.length));
};

describe("EC-SYN-44 · a change from outside touches only what changed", () => {
  it("one letter is one small step, however long the page is", async () => {
    const { a, b } = await two(page(200));
    const ranges: number[] = [];
    b.tiptap.on("transaction", ({ transaction }) => {
      for (const map of transaction.mapping.maps)
        map.forEach((from, to, _start, end) => void ranges.push(end - from + (to - from)));
    });
    write(a, "line 100", "!");
    await until(() => expect(b.getText()).toContain("line 100!"));
    expect(ranges).toEqual([1]);
  });

  it("selected blocks stay selected while somebody writes above, below and in them", async () => {
    const { a, b } = await two();
    const ids = b.blocks
      .list()
      .slice(2, 4)
      .map((x) => x.id);
    expect(b.blocks.select(ids)).toBe(true);
    const kind = b.tiptap.state.selection.constructor.name;
    for (const place of ["Plan", "line 1", "line 5"]) write(a, place, " more");
    await until(() => expect(b.getText()).toContain("line 5 more"));
    expect(b.tiptap.state.selection.constructor.name).toBe(kind);
    expect(
      b.tiptap.state.doc.textBetween(
        b.tiptap.state.selection.from,
        b.tiptap.state.selection.to,
        "|",
      ),
    ).toBe("line 1 more|line 2");
  });

  it("the caret stays with the letter before it, and follows its block to another place", async () => {
    const { a, b } = await two();
    const end = at(b, "line 2") + "line 2".length;
    b.selection.set(end);
    write(a, "line 2", " from Ada");
    await until(() => expect(b.getText()).toContain("from Ada"));
    expect(b.tiptap.state.selection.from).toBe(end);
    const list = a.blocks.list();
    const [first, line2] = [list[0], list[3]];
    if (first && line2) a.blocks.move(line2.id, { before: first.id });
    await until(() => expect(b.getText().startsWith("line 2")).toBe(true));
    const { $from } = b.tiptap.state.selection;
    expect($from.parent.textContent).toBe("line 2 from Ada");
    expect($from.parentOffset).toBe("line 2".length);
  });
});

describe("EC-SYN-45 · a merge the page does not allow is repaired, not deleted", () => {
  it("two people each remove one of the two lines of a callout: it keeps an empty line, once", async () => {
    const { a, b, sync } = await two(
      doc(h(1, text("Plan")), {
        type: "callout",
        content: [p(text("one")), p(text("two"))],
      }),
    );
    w.cut("ada");
    const line = (e: SatrainEditor, words: string) =>
      e.blocks.list().find((x) => x.type === "paragraph" && x.text === words)?.id ?? "";
    a.blocks.remove(line(a, "one") as never);
    b.blocks.remove(line(b, "two") as never);
    w.back("ada");
    await until(() => {
      for (const e of [a, b]) {
        expect(e.getText()).not.toMatch(/one|two/);
        expect(JSON.stringify(e.getJSON())).toBe(JSON.stringify(a.getJSON()));
        expect(e.blocks.list({ type: "callout" })).toHaveLength(1);
        expect(e.blocks.list({ type: "paragraph" })).toHaveLength(1);
      }
      // Written down as well, by one of the two.
      for (const s of sync)
        expect(s.doc.getXmlFragment("satrain").toString()).toMatch(
          /<callout[^>]*><paragraph[^>]*><\/paragraph><\/callout>/,
        );
    });
  });

  it("an element with something in it that does not belong there loses nothing", async () => {
    const { a, b, sync } = await two();
    const [mine] = sync;
    const fragment = mine.doc.getXmlFragment("satrain");
    const odd = new Y.XmlElement("bulletList");
    const words = new Y.XmlElement("paragraph");
    const run = new Y.XmlText();
    run.insert(0, "words that matter");
    words.insert(0, [run]);
    odd.insert(0, [words]);
    mine.doc.transact(() => fragment.insert(1, [odd]));
    await until(() => {
      for (const e of [a, b]) expect(e.getText()).toContain("words that matter");
      expect(fragment.toString()).not.toContain("bulletlist");
      expect(fragment.toString().match(/words that matter/g)).toHaveLength(1);
    });
  });
});
