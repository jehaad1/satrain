// @vitest-environment jsdom
import { build, type SatrainEditor } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sleep } from "./helpers.ts";
import { world } from "./rooms.ts";

let w: ReturnType<typeof world>;
afterEach(() => w?.end());
const { doc, p, text } = build;
const row = (...words: string[]) => ({
  type: "tableRow",
  content: words.map((t) => ({ type: "tableCell", content: [p(text(t))] })),
});
const page = doc({ type: "table", content: [row("a", "b"), row("c", "d")] }, p(text("below")));

/** The words of every row; an empty cell is "". */
const cells = (e: SatrainEditor): string[][] => {
  const out: string[][] = [];
  e.tiptap.state.doc.descendants((n) => {
    if (n.type.name === "tableRow") out.push(n.children.map((c) => c.textContent));
  });
  return out;
};
const inCell = (e: SatrainEditor, words: string): void => {
  e.tiptap.state.doc.descendants((n, pos) => {
    if (n.isTextblock && n.textContent === words) e.selection.set(pos + 1);
  });
};
const until = (check: () => void): Promise<void> =>
  vi.waitFor(check, { timeout: 9000, interval: 5 });
const all = JSON.stringify;

describe("EC-SYN-54 · several people repair one table at the same moment", () => {
  it("the cells that were missing are there once", async () => {
    w = world({});
    const people = ["ada", "bob", "eve"];
    const [a, b, c] = people.map((name) => w.join(name, { content: page }).editor);
    if (!a || !b || !c) throw new Error("three editors expected");
    await until(() => {
      for (const e of [a, b, c]) expect(cells(e)).toHaveLength(2);
    });
    // One adds a column and another one a row: the new row is a cell short.
    w.cut("ada");
    w.cut("bob");
    inCell(a, "b");
    a.commands.addColumnAfter();
    inCell(b, "d");
    b.commands.addRowAfter();
    // Before anybody has repaired it the line breaks: each repairs it alone. The first repair comes 80 ms after the
    // rows, so nobody looks for them now and then: a line breaks when they are there, and eve has them from the server.
    const ragged = (e: SatrainEditor): boolean => all(cells(e).map((r) => r.length)) === "[3,3,2]";
    const broken: string[] = [];
    let onServer = false;
    const look = (): void => {
      onServer ||= ragged(c);
      [a, b, c].forEach((e, i) => {
        const name = people[i] ?? "";
        if (!onServer || !ragged(e) || broken.includes(name)) return;
        broken.push(name);
        queueMicrotask(() => w.cut(name));
      });
    };
    for (const e of [a, b, c]) e.tiptap.on("transaction", look);
    for (const name of people) w.back(name);
    await until(() => expect([...broken].sort()).toEqual(people));
    await until(() => {
      for (const e of [a, b, c]) expect(cells(e).map((r) => r.length)).toEqual([3, 3, 3]);
    });
    for (const name of people) w.back(name);
    await sleep(3000);
    await until(() => {
      expect(all(a.getJSON())).toBe(all(b.getJSON()));
      expect(all(a.getJSON())).toBe(all(c.getJSON()));
    });
    expect(cells(a)).toEqual([
      ["a", "b", ""],
      ["c", "d", ""],
      ["", "", ""],
    ]);
  }, 30_000);

  it("words written in such a cell stay", async () => {
    w = world({});
    const [a, b] = ["ada", "bob"].map((name) => w.join(name, { content: page }).editor);
    if (!a || !b) throw new Error("two editors expected");
    await until(() => expect(cells(b)).toHaveLength(2));
    w.cut("ada");
    w.cut("bob");
    for (const [e, words] of [
      [a, "from ada"],
      [b, "from bob"],
    ] as const) {
      // Both have the same ragged table and repair it alone, then write in the new cell.
      const { tr, doc: now } = e.tiptap.state;
      let last = 0;
      now.descendants((n, pos) => {
        if (n.type.name === "tableCell") last = pos + n.nodeSize;
      });
      e.tiptap.view.dispatch(tr.delete(last - (now.resolve(last).nodeBefore?.nodeSize ?? 0), last));
      expect(cells(e)).toEqual([
        ["a", "b"],
        ["c", ""],
      ]);
      inCell(e, "");
      e.tiptap.commands.insertContent(words);
    }
    w.back("ada");
    w.back("bob");
    await sleep(2500);
    await until(() => expect(all(a.getJSON())).toBe(all(b.getJSON())));
    expect(a.getText()).toContain("from ada");
    expect(a.getText()).toContain("from bob");
    expect(new Set(cells(a).map((r) => r.length)).size).toBe(1);
  }, 30_000);

  it("two people do the same thing to a row: it is done once", async () => {
    for (const what of ["toggleHeaderRow", "moveRowDown"]) {
      w = world({});
      const [a, b] = ["ada", "bob"].map((name) => w.join(name, { content: page }).editor);
      if (!a || !b) throw new Error("two editors expected");
      await until(() => expect(cells(b)).toHaveLength(2));
      w.cut("ada");
      w.cut("bob");
      for (const e of [a, b]) {
        inCell(e, "a");
        (e.commands as unknown as Record<string, () => boolean>)[what]?.(); // as-ok: by name
      }
      w.back("ada");
      w.back("bob");
      await sleep(1500);
      await until(() => expect(all(a.getJSON())).toBe(all(b.getJSON())));
      const rows = [
        ["a", "b"],
        ["c", "d"],
      ];
      expect(cells(a), what).toEqual(what === "moveRowDown" ? rows.reverse() : rows);
      await w.end();
    }
  }, 30_000);

  it("what somebody writes in a cell that becomes a header stays in that cell", async () => {
    w = world({});
    const [a, b] = ["ada", "bob"].map((name) => w.join(name, { content: page }).editor);
    if (!a || !b) throw new Error("two editors expected");
    await until(() => expect(cells(b)).toHaveLength(2));
    w.cut("ada");
    w.cut("bob");
    inCell(a, "a");
    a.commands.toggleHeaderRow();
    inCell(b, "b");
    b.tiptap.commands.insertContent("x");
    b.selection.set(b.tiptap.state.selection.$from.end());
    b.tiptap.commands.splitBlock();
    b.tiptap.commands.insertContent("new");
    w.back("ada");
    w.back("bob");
    await sleep(1500);
    await until(() => expect(all(a.getJSON())).toBe(all(b.getJSON())));
    expect(cells(a)).toEqual([
      ["a", "xbnew"],
      ["c", "d"],
    ]);
  }, 30_000);
});
