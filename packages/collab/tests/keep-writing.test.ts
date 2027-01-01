// @vitest-environment jsdom
import { build, type SatrainEditor } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sleep } from "./helpers.ts";
import { memoryKeyValue, world } from "./rooms.ts";

let w: ReturnType<typeof world>;
afterEach(() => w?.end());
const { doc, h, p, text } = build;
const until = (check: () => void): Promise<void> => vi.waitFor(check, { timeout: 6000 });
const page = () =>
  doc(h(1, text("Plan")), ...Array.from({ length: 5 }, (_, i) => p(text(`line ${i}`))));

const two = async (lag?: () => number) => {
  w = world(lag ? { lag } : {});
  const a = w.join("ada", { content: page() });
  const b = w.join("bob");
  await until(() => expect(b.editor.blocks.list().length).toBe(6));
  return { a: a.editor, b: b.editor };
};
const idOf = (e: SatrainEditor, words: string) => {
  const found = e.blocks.list().find((x) => x.text.startsWith(words));
  if (!found) throw new Error(`no block starts with ${words}`);
  return found.id;
};
const caretAfter = (e: SatrainEditor, words: string): void => {
  e.tiptap.state.doc.descendants((n, pos) => {
    const at = n.isText ? (n.text?.indexOf(words) ?? -1) : -1;
    if (at >= 0) e.selection.set(pos + at + words.length);
  });
};
/** Type at the caret, as keys do. */
const type = (e: SatrainEditor, words: string): void => {
  for (const letter of words) e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(letter));
};
const same = (a: SatrainEditor, b: SatrainEditor): void =>
  expect(JSON.stringify(a.getJSON())).toBe(JSON.stringify(b.getJSON()));
const lines = (e: SatrainEditor): string[] => e.blocks.list().map((x) => x.text);

describe("EC-SYN-47 · words written in a block that somebody else moves at that moment", () => {
  it("move to the new place, once, and the next letters follow them", async () => {
    const { a, b } = await two();
    caretAfter(b, "line 3");
    w.cut("bob");
    type(b, " and more");
    a.blocks.move(idOf(a, "line 3"), { before: idOf(a, "Plan") });
    w.back("bob");
    await until(() => expect(lines(a)[0]).toBe("line 3 and more"));
    type(b, " words");
    await until(() => expect(lines(a)[0]).toBe("line 3 and more words"));
    same(a, b);
    expect(lines(a)).toHaveLength(6);
  });

  it("stay when the block becomes something else, also in the middle and beside words of the other", async () => {
    const { a, b } = await two();
    caretAfter(b, "li");
    w.cut("bob");
    type(b, "XY");
    caretAfter(a, "line 2");
    type(a, " from Ada");
    a.selection.set(a.tiptap.state.selection.from);
    a.commands.setHeading({ level: 2 });
    caretAfter(b, "liXY");
    w.back("bob");
    await until(() => {
      same(a, b);
      expect(a.getText()).toMatch(/liXYne/);
      expect(a.getText()).toContain("line 2 from Ada");
    });
  });

  it("go into the title when the line is made a toggle, and out of it when the toggle is a line again", async () => {
    const { a, b } = await two();
    const id = idOf(a, "line 2");
    caretAfter(b, "line 2");
    w.cut("bob");
    type(b, " and more");
    caretAfter(a, "line 2");
    a.commands.insertToggle();
    w.back("bob");
    const toggle = () => a.blocks.list().find((x) => x.type === "toggle");
    await until(() => {
      same(a, b);
      expect(toggle()?.text).toContain("line 2 and more");
    });
    expect(toggle()?.id).toBe(id);
    expect(a.getText().match(/line 2/g)).toHaveLength(1);
    // He goes on in the title, and she takes the toggle away again.
    caretAfter(b, "and more");
    w.cut("bob");
    type(b, " words");
    a.commands.undo();
    w.back("bob");
    await until(() => {
      same(a, b);
      expect(a.blocks.list().find((x) => x.id === id)?.text).toBe("line 2 and more words");
    });
    expect(toggle()).toBeUndefined();
    expect(a.getText().match(/line 2/g)).toHaveLength(1);
  });

  it("a title whose toggle is deleted comes back as a line with the id of the toggle", async () => {
    const { a, b } = await two();
    caretAfter(a, "line 2");
    a.commands.insertToggle();
    const id = a.blocks.list().find((x) => x.type === "toggle")?.id;
    await until(() => expect(b.blocks.list().some((x) => x.type === "toggle")).toBe(true));
    caretAfter(b, "line 2");
    w.cut("bob");
    type(b, " and a whole sentence");
    if (id) a.blocks.remove(id);
    w.back("bob");
    await until(() => {
      same(a, b);
      expect(a.blocks.list().find((x) => x.id === id)?.text).toBe("line 2 and a whole sentence");
    });
  });

  it("follow the line when it is joined with one that goes away in the same moment, and is written again later", async () => {
    // Ada moves the line and writes in it, which writes the title anew; Bob joins the line with the old title.
    const { a, b } = await two();
    w.cut("bob");
    const line = idOf(b, "line 0");
    b.tiptap.state.doc.descendants((n, pos) => {
      if (n.attrs["id"] === line) b.selection.set(pos + 1);
    });
    b.tiptap.commands.joinBackward();
    expect(lines(b)[0]).toBe("Planline 0");
    a.blocks.move(idOf(a, "line 0"), { before: idOf(a, "Plan") });
    caretAfter(a, "line 0");
    type(a, " and more");
    w.back("bob");
    await until(() => {
      same(a, b);
      expect(a.getText().split(" and more")).toHaveLength(2);
      expect(a.getText().split("line 0")).toHaveLength(2);
    });
  });

  it("no letter is lost or out of order while the block is moved again and again", async () => {
    const { a, b } = await two(() => 5 + Math.random() * 40);
    caretAfter(b, "line 2");
    const words = " the quick brown fox jumps over the lazy dog";
    const moving = (async () => {
      for (const to of ["Plan", "line 4", "line 0", "line 3"]) {
        await sleep(90);
        a.blocks.move(idOf(a, "line 2"), { before: idOf(a, to) });
      }
    })();
    for (const letter of words) {
      type(b, letter);
      await sleep(9);
    }
    await moving;
    await until(() => {
      same(a, b);
      expect(lines(a).filter((t) => t.startsWith("line 2"))).toEqual([`line 2${words}`]);
    });
  });

  it("an undo of the move keeps what the other wrote since", async () => {
    const { a, b } = await two();
    a.blocks.move(idOf(a, "line 3"), { before: idOf(a, "Plan") });
    await until(() => expect(lines(b)[0]).toBe("line 3"));
    caretAfter(b, "line 3");
    type(b, " kept");
    await until(() => expect(lines(a)[0]).toBe("line 3 kept"));
    a.commands.undo();
    await until(() => {
      expect(lines(a)).toEqual(["Plan", "line 0", "line 1", "line 2", "line 3 kept", "line 4"]);
      same(a, b);
    });
  });

  it("a new item in a list that moves goes with the list, also when the move is undone", async () => {
    const { a, b } = await two();
    a.setContent(
      doc(
        h(1, text("Plan")),
        p(text("line 0")),
        build.tasks([false, text("one")], [false, text("two")]),
      ),
      { keepHistory: true },
    );
    await until(() => expect(b.getText()).toContain("two"));
    const list = () => a.blocks.list().find((x) => x.type === "taskList")?.id ?? "";
    const enter = (words: string): void => {
      b.tiptap.commands.splitListItem("taskItem");
      type(b, words);
    };
    caretAfter(b, "one");
    w.cut("bob");
    enter("written offline");
    a.blocks.move(list() as never, { before: idOf(a, "Plan") });
    w.back("bob");
    await until(() => {
      same(a, b);
      expect(a.getText()).toMatch(/^one\s+written offline\s+two\s+Plan/);
    });
    enter("and later");
    await until(() => expect(a.getText()).toContain("and later"));
    a.commands.undo();
    await until(() => {
      same(a, b);
      expect(a.getText()).toMatch(/^Plan\s+line 0\s+one\s+written offline\s+and later\s+two/);
    });
  });

  it("an undo of a new block keeps it when somebody else wrote in it", async () => {
    const { a, b } = await two();
    a.blocks.insert({ type: "heading", attrs: { level: 2 } }, { after: idOf(a, "line 1") });
    await until(() => expect(b.blocks.list()).toHaveLength(7));
    const empty = b.blocks.list().find((x) => x.text === "");
    b.tiptap.state.doc.descendants((n, pos) => {
      if (n.attrs["id"] === empty?.id) b.selection.set(pos + 1);
    });
    type(b, "Title by Bob");
    await until(() => expect(a.getText()).toContain("Title by Bob"));
    a.commands.undo();
    await until(() => same(a, b));
    expect(a.getText()).toContain("Title by Bob");
    // It is still the same block: its id is what comments, links and agents know it by.
    const kept = a.blocks.list().find((x) => x.text === "Title by Bob");
    expect(kept).toMatchObject({ id: empty?.id, type: "heading", attrs: { level: 2 } });
  });

  it("an undo of a change to a block with words of somebody else is still an undo", async () => {
    const { a, b } = await two();
    caretAfter(b, "Plan");
    type(b, " by Bob");
    await until(() => expect(a.getText()).toContain("Plan by Bob"));
    const level = (e: SatrainEditor) => e.blocks.list()[0]?.attrs["level"];
    const before = level(a);
    expect(a.blocks.update(idOf(a, "Plan"), { attrs: { level: 3 } })).toBe(true);
    await until(() => expect(level(b)).toBe(3));
    a.commands.undo();
    await until(() => expect(level(b)).toBe(before));
    same(a, b);
    expect(a.getText()).toContain("Plan by Bob");
  });
});

describe("EC-SYN-47 · after a reload without a line", () => {
  it("what was typed before it still goes with its block", async () => {
    const store = memoryKeyValue();
    w = world();
    const a = w.join("ada", { content: page() }).editor;
    const first = w.join("bob", { store });
    await until(() => expect(first.editor.blocks.list()).toHaveLength(6));
    w.cut("bob");
    caretAfter(first.editor, "line 3");
    type(first.editor, " typed offline");
    await sleep(30);
    first.editor.destroy();
    const b = w.join("bob", { store }).editor;
    await until(() => expect(b.getText()).toContain("typed offline"));
    a.blocks.move(idOf(a, "line 3"), { before: idOf(a, "Plan") });
    w.back("bob");
    await until(() => {
      same(a, b);
      expect(lines(a)[0]).toBe("line 3 typed offline");
    });
    expect(lines(a)).toHaveLength(6);
  });
});

describe("EC-SYN-49 · undo with other people here", () => {
  it("two quick commands and the letters around them are steps of their own", async () => {
    const { a } = await two();
    caretAfter(a, "line 0");
    type(a, "abc");
    a.blocks.move(idOf(a, "line 4"), { before: idOf(a, "Plan") });
    a.blocks.move(idOf(a, "line 3"), { before: idOf(a, "Plan") });
    type(a, "def");
    const seen: string[] = [];
    while (a.can().undo() && seen.length < 9) {
      a.commands.undo();
      seen.push(lines(a).join("|"));
    }
    expect(seen).toEqual([
      "line 4|line 3|Plan|line 0abc|line 1|line 2",
      "line 4|Plan|line 0abc|line 1|line 2|line 3",
      "Plan|line 0abc|line 1|line 2|line 3|line 4",
      "Plan|line 0|line 1|line 2|line 3|line 4",
    ]);
  });
});

describe("EC-SYN-48 · words written in a block that somebody else deletes", () => {
  it("a page written offline comes back at its place; two letters do not", async () => {
    const { a, b } = await two();
    w.cut("bob");
    caretAfter(b, "line 1");
    type(b, " with a whole paragraph written on the train");
    caretAfter(b, "line 3");
    type(b, " x");
    a.blocks.remove(idOf(a, "line 1"));
    a.blocks.remove(idOf(a, "line 3"));
    w.back("bob");
    await until(() => {
      same(a, b);
      expect(lines(a)).toEqual([
        "Plan",
        "line 0",
        "line 1 with a whole paragraph written on the train",
        "line 2",
        "line 4",
      ]);
    });
  });

  /** Bob's caret in the block that is empty, and what he writes there reaches nobody yet. */
  const inTheEmptyOne = async (a: SatrainEditor, b: SatrainEditor, words: string) => {
    await until(() => expect(b.blocks.list()).toHaveLength(a.blocks.list().length));
    w.cut("bob");
    b.tiptap.state.doc.descendants((n, pos) => {
      if (n.isTextblock && n.content.size === 0) b.selection.set(pos + 1);
    });
    type(b, words);
    expect(b.getText()).toContain(words);
  };

  it.each(["callout", "table"] as const)(
    "EC-SYN-72 an undo takes a %s away before it saw the one letter in it: the letter stays",
    async (kind) => {
      const { a, b } = await two();
      caretAfter(a, "line 1");
      if (kind === "table") a.commands.insertTable({ rows: 1, cols: 1 });
      else a.blocks.insert({ type: "callout" }, { after: idOf(a, "line 1") });
      await inTheEmptyOne(a, b, "X");
      a.commands.undo();
      // What comes after it in the same message does not hide the undo.
      a.blocks.remove(idOf(a, "line 4"));
      w.back("bob");
      await until(() => {
        same(a, b);
        expect(lines(a).filter((line) => line !== "")).toEqual([
          ...["Plan", "line 0", "line 1", "X", "line 2", "line 3"],
        ]);
      });
    },
  );

  it("EC-SYN-72 a redo takes a block away again: the letters of that moment stay", async () => {
    const { a, b } = await two();
    a.blocks.remove(idOf(a, "line 3"));
    await until(() => expect(lines(b)).not.toContain("line 3"));
    a.commands.undo();
    await until(() => expect(lines(b)).toContain("line 3"));
    w.cut("bob");
    caretAfter(b, "line 3");
    type(b, " x");
    a.commands.redo();
    w.back("bob");
    await until(() => {
      same(a, b);
      expect(a.getText()).toContain(" x");
    });
  });
});
