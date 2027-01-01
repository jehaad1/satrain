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
  const agree = async () => {
    await pass(150);
    expect(a.getJSON()).toEqual(b.getJSON());
    for (const e of editors) expect(e.sync?.pending.getSnapshot()).toBe(0);
    return a.getText();
  };
  const join = async () => {
    down.delete(0);
    await pass(150);
    down.delete(1);
    return agree();
  };
  return { a, b, join, agree };
}

it("EC-SYN-44 replacing a selected direction keeps the whole word selected", async () => {
  const { a, b, join, agree } = await offline("go east now");
  a.selection.set(4, 8);
  a.commands.insertText("west");
  b.selection.set(16);
  b.commands.insertText("!");
  b.selection.set(4, 8);
  expect(await join()).toBe("go west now\n\nok!");
  const { doc, selection } = b.tiptap.state;
  expect.soft(doc.textBetween(selection.from, selection.to)).toBe("west");
  b.commands.insertText("north");
  expect(await agree()).toBe("go north now\n\nok!");
});

it("EC-SYN-44 typing continues after my replacement when Enter takes it to the next line", async () => {
  const { a, b, join, agree } = await offline("hello world");
  a.selection.set(6);
  a.tiptap.commands.splitBlock();
  b.selection.set(7, 12);
  b.commands.insertText("Sam");
  expect(await join()).toBe("hello\n\n Sam\n\nok");
  b.commands.insertText("!");
  expect(await agree()).toBe("hello\n\n Sam!\n\nok");
});

it("EC-SYN-44 a caret at the start of an Arabic line stays before the replacement word", async () => {
  const { a, b, join, agree } = await offline("سلم جديد");
  a.selection.set(1, 4);
  a.commands.insertText("اسم");
  b.selection.set(13);
  b.commands.insertText("!");
  b.selection.set(1);
  expect(await join()).toBe("اسم جديد\n\nok!");
  expect.soft(b.tiptap.state.selection.from).toBe(1);
  b.commands.insertText("هذا ");
  expect(await agree()).toBe("هذا اسم جديد\n\nok!");
});

it("EC-SYN-44 deleting the first of two identical words keeps the second one selected", async () => {
  const { a, b, join, agree } = await offline("no no thanks");
  a.tiptap.view.dispatch(a.tiptap.state.tr.delete(1, 4));
  b.selection.set(17);
  b.commands.insertText("!");
  b.selection.set(4, 6);
  expect(await join()).toBe("no thanks\n\nok!");
  const { doc, selection } = b.tiptap.state;
  expect.soft(doc.textBetween(selection.from, selection.to)).toBe("no");
  b.commands.insertText("yes");
  expect(await agree()).toBe("yes thanks\n\nok!");
});

it("EC-SYN-44 a word stays selected when a long paragraph gains a prefix and suffix", async () => {
  const line = `${"a".repeat(2500)}guide${"b".repeat(2500)}`;
  const { a, b, join } = await offline(line);
  a.tiptap.view.dispatch(
    a.tiptap.state.tr.insertText("!", line.length + 1).insertText("prefix", 1),
  );
  b.selection.set(line.length + 3, line.length + 5);
  b.commands.insertText("OK!");
  b.selection.set(2501, 2506);
  expect(await join()).toBe(`prefix${line}!\n\nOK!`);
  const { doc, selection } = b.tiptap.state;
  expect(doc.textBetween(selection.from, selection.to)).toBe("guide");
});
