// @vitest-environment jsdom
import { build, type SatrainEditor } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { world } from "./rooms.ts";

let w: ReturnType<typeof world>;
afterEach(() => w?.end());
const { doc, h, p, text } = build;
const until = (check: () => void): Promise<void> => vi.waitFor(check, { timeout: 6000 });

const two = async (content: ReturnType<typeof doc>) => {
  w = world({});
  const a = w.join("ada", { content }).editor;
  const b = w.join("bob").editor;
  await until(() => {
    expect(b.getText()).toBe(a.getText());
    expect(b.getText()).not.toBe("");
  });
  return { a, b };
};
const caretAfter = (e: SatrainEditor, words: string): void => {
  e.tiptap.state.doc.descendants((n, pos) => {
    const at = n.isText ? (n.text?.indexOf(words) ?? -1) : -1;
    if (at >= 0) e.selection.set(pos + at + words.length);
  });
};
/** A key as a browser sends it: the event first, then the letter where the caret is. */
const press = (e: SatrainEditor, key: string): void => {
  const { view } = e.tiptap;
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
  const goesOn = view.dom.dispatchEvent(event);
  if (goesOn && key.length === 1) view.dispatch(view.state.tr.insertText(key));
};
const type = (e: SatrainEditor, words: string): void => {
  for (const letter of words) press(e, letter);
};
const remove = (e: SatrainEditor, words: string): void => {
  const { tr, doc: page } = e.tiptap.state;
  let range: [number, number] | null = null;
  page.descendants((n, pos) => {
    if (
      n.isBlock &&
      n.textContent.startsWith(words) &&
      !n.type.name.endsWith("List") &&
      !range &&
      n.type.name !== "table"
    )
      range = [pos, pos + n.nodeSize];
    return range === null;
  });
  if (!range) throw new Error(`no block starts with ${words}: ${lines(e)}`);
  e.tiptap.view.dispatch(tr.delete(range[0], range[1]));
};
const lines = (e: SatrainEditor): string[] => {
  const out: string[] = [];
  e.tiptap.state.doc.descendants((n) => {
    if (n.isTextblock) out.push(`${n.type.name}:${n.textContent}`);
  });
  return out;
};
const same = (a: SatrainEditor, b: SatrainEditor): Promise<void> =>
  until(() => expect(JSON.stringify(a.getJSON())).toBe(JSON.stringify(b.getJSON())));
const plain = () => doc(h(1, text("Plan")), p(text("mine")), p(text("Below line")));

describe("EC-SYN-53 · the block I am writing in is taken away by somebody else", () => {
  it("my next words begin a line of their own, and one undo takes it back", async () => {
    const { a, b } = await two(plain());
    caretAfter(b, "mine");
    remove(a, "mine");
    await until(() => expect(b.getText()).not.toContain("mine"));
    expect(lines(b)).toEqual(["heading:Plan", "paragraph:Below line"]); // nothing is added yet
    type(b, "delta");
    await until(() =>
      expect(lines(a)).toEqual(["heading:Plan", "paragraph:delta", "paragraph:Below line"]),
    );
    await same(a, b);
    b.commands.undo();
    expect(lines(b)).toEqual(["heading:Plan", "paragraph:Below line"]);
  });

  it("Enter gives one empty line; the first Backspace does nothing to the line of somebody else", async () => {
    const { a, b } = await two(plain());
    caretAfter(b, "mine");
    remove(a, "mine");
    await until(() => expect(b.getText()).not.toContain("mine"));
    press(b, "Backspace");
    expect(lines(b)).toEqual(["heading:Plan", "paragraph:Below line"]);
    press(b, "Enter");
    expect(lines(b)).toEqual(["heading:Plan", "paragraph:", "paragraph:Below line"]);
  });

  it("a space alone begins no line, and no line begins with it", async () => {
    const { a, b } = await two(plain());
    caretAfter(b, "mine");
    remove(a, "mine");
    await until(() => expect(b.getText()).not.toContain("mine"));
    press(b, " ");
    expect(lines(b)).toEqual(["heading:Plan", "paragraph:Below line"]);
    type(b, "delta echo");
    expect(lines(b)).toEqual(["heading:Plan", "paragraph:delta echo", "paragraph:Below line"]);
  });

  it("a person who puts the caret somewhere writes there", async () => {
    const { a, b } = await two(plain());
    caretAfter(b, "mine");
    remove(a, "mine");
    await until(() => expect(b.getText()).not.toContain("mine"));
    b.tiptap.view.dom.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    type(b, "X");
    expect(lines(b)).toEqual(["heading:Plan", "paragraph:XBelow line"]);
  });

  it("the last block of the page, and the only one", async () => {
    const { a, b } = await two(doc(p(text("top")), p(text("mine"))));
    caretAfter(b, "mine");
    remove(a, "mine");
    await until(() => expect(lines(b)).toEqual(["paragraph:top"]));
    type(b, "on");
    expect(lines(b)).toEqual(["paragraph:top", "paragraph:on"]);
    await same(a, b);
  });

  it("an item of a list is followed by an item, a row by a line behind the table", async () => {
    const cell = (words: string) => ({ type: "tableCell", content: [p(text(words))] });
    const row = (...cells: string[]) => ({ type: "tableRow", content: cells.map(cell) });
    const page = doc(
      build.tasks([false, text("one")], [false, text("mine")], [false, text("three")]),
      { type: "table", content: [row("r1", "r1b"), row("yours", "r2b"), row("r3", "r3b")] },
      p(text("after")),
    );
    const { a, b } = await two(page);
    caretAfter(b, "mine");
    remove(a, "mine");
    await until(() => expect(b.getText()).not.toContain("mine"));
    type(b, "two");
    await until(() => expect(a.getText()).toMatch(/one[\s\S]*two[\s\S]*three/));
    expect(JSON.stringify(b.getJSON()).match(/"taskItem"/g)).toHaveLength(3);
    caretAfter(b, "yours");
    remove(a, "yours");
    await until(() => expect(b.getText()).not.toContain("yours"));
    type(b, "kept");
    expect(lines(b).slice(3)).toEqual(
      ["r1", "r1b", "r3", "r3b", "kept", "after"].map((x) => `paragraph:${x}`),
    );
    await same(a, b);
  });

  it("a block that becomes a picture or a table: the words go behind it", async () => {
    const { a, b } = await two(plain());
    caretAfter(b, "mine");
    const { tr, schema, doc: page } = a.tiptap.state;
    const [pos, size] = [page.child(0).nodeSize, page.child(1).nodeSize];
    const image = schema.nodes["image"]?.createAndFill({
      src: "https://example.com/a.png",
      id: page.child(1).attrs["id"],
    });
    if (!image) throw new Error("no picture");
    a.tiptap.view.dispatch(tr.replaceWith(pos, pos + size, image));
    await until(() => expect(b.tiptap.state.doc.child(1).type.name).toBe("image"));
    type(b, "delta");
    expect(b.tiptap.state.doc.child(1).type.name).toBe("image");
    expect(lines(b).slice(-2)).toEqual(["paragraph:delta", "paragraph:Below line"]);
    await same(a, b);
  });

  it("the block comes back with an undo: so does the caret", async () => {
    const { a, b } = await two(plain());
    caretAfter(b, "mi");
    remove(a, "mine");
    await until(() => expect(b.getText()).not.toContain("mine"));
    a.commands.undo();
    await until(() => expect(b.getText()).toContain("mine"));
    type(b, "X");
    expect(lines(b)).toContain("paragraph:miXne");
  });

  it("the page that arrives when I join is not somebody taking my line away", async () => {
    for (const focus of ["start", undefined] as const) {
      const { a, b } = await two(plain());
      b.focus(focus);
      type(b, "My ");
      await same(a, b);
      expect(lines(b), String(focus)).toEqual([
        "heading:My Plan",
        "paragraph:mine",
        "paragraph:Below line",
      ]);
      await w.end();
    }
  });

  it("a place the host or a command chooses is a choice, also when the caret is there already", async () => {
    const { a, b } = await two(doc(p(text("mine")), p(text("Below line"))));
    caretAfter(b, "mine");
    remove(a, "mine");
    await until(() => expect(b.getText()).not.toContain("mine"));
    b.focus("start");
    type(b, "My ");
    await same(a, b);
    expect(lines(b)).toEqual(["paragraph:My Below line"]);
  });
});
