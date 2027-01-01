// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

async function offline(line: string) {
  const { editors, down } = await room(
    build.doc(build.p(build.text(line)), build.p(build.text("ok"))),
  );
  const [a, b] = editors;
  if (!a || !b) throw new Error("Missing writer");
  down.add(0).add(1);
  const join = async () => {
    down.delete(0);
    await pass(150);
    down.delete(1);
    await pass(150);
    expect(a.getJSON()).toEqual(b.getJSON());
    const { doc, selection } = b.tiptap.state;
    return doc.textBetween(selection.from, selection.to);
  };
  return { a, b, join };
}

it("EC-SYN-44 the second of two same words stays selected when the line moves and both ends change", async () => {
  const { a, b, join } = await offline("aa bb cc");
  const { view } = a.tiptap;
  view.dispatch(view.state.tr.insertText(" end", 9));
  view.dispatch(view.state.tr.insertText("aa ", 1));
  a.blocks.sort("doc");
  b.selection.set(13);
  b.commands.insertText("!");
  b.selection.set(4, 6);
  expect(await join()).toBe("bb");
});

it("EC-SYN-44 a word pasted in bold keeps the selection when the end of the line changes too", async () => {
  const { a, b, join } = await offline("the red fox runs");
  const { view } = a.tiptap;
  const { schema } = view.state;
  view.dispatch(view.state.tr.insertText("!", 17));
  view.dispatch(view.state.tr.replaceWith(5, 8, schema.text("red", [schema.mark("bold")])));
  view.dispatch(view.state.tr.insertText("See ", 1));
  b.selection.set(21);
  b.commands.insertText("!");
  b.selection.set(7, 12);
  expect(await join()).toBe("d fox");
});

it("EC-SYN-44 a letter typed twice offline: the next one comes behind both", async () => {
  const { a, b, join } = await offline("hel");
  a.blocks.sort("doc");
  b.selection.set(4);
  b.commands.insertText("l");
  await join();
  b.commands.insertText("o");
  await pass(150);
  expect(a.getText()).toContain("hello");
  expect(a.getJSON()).toEqual(b.getJSON());
});

it("EC-SYN-44 both write in the line, a caret stays behind its own words", async () => {
  const { a, b, join } = await offline("aa bb cc");
  const { view } = a.tiptap;
  view.dispatch(view.state.tr.insertText(" end", 9));
  view.dispatch(view.state.tr.insertText("aa ", 1));
  a.blocks.sort("doc");
  b.selection.set(6);
  b.commands.insertText("X");
  await join();
  b.commands.insertText("Y");
  await pass(150);
  expect(a.getText()).toContain("aa aa bbXY cc end");
  expect(a.getJSON()).toEqual(b.getJSON());
});
