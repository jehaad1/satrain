// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

async function together() {
  const { editors, down } = await room(
    build.doc(build.p(build.text("a red fox")), build.p(build.text("ok"))),
  );
  const [a, b] = editors;
  if (!a || !b) throw new Error("Missing writer");
  down.add(0).add(1);
  a.selection.set(3, 6);
  b.selection.set(14);
  b.commands.insertText("!");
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

it("EC-SYN-44 a paste of the same word in bold keeps a selection that includes the next word", async () => {
  const { a, b, join, agree } = await together();
  const { schema, tr } = a.tiptap.state;
  a.tiptap.view.dispatch(tr.replaceSelectionWith(schema.text("red", [schema.mark("bold")]), false));
  b.selection.set(3, 10);
  expect(await join()).toBe("a red fox\n\nok!");
  const { doc, selection } = b.tiptap.state;
  expect.soft(doc.textBetween(selection.from, selection.to)).toBe("red fox");
  b.commands.insertText("wolf");
  expect(await agree()).toBe("a wolf\n\nok!");
});

it("EC-SYN-44 a capitalization change keeps the caret between two unchanged letters", async () => {
  const { a, b, join, agree } = await together();
  a.commands.insertText("Red");
  b.selection.set(5);
  expect(await join()).toBe("a Red fox\n\nok!");
  expect.soft(b.tiptap.state.selection.from).toBe(5);
  b.commands.insertText("e");
  expect(await agree()).toBe("a Reed fox\n\nok!");
});

it("EC-SYN-85 Enter in the middle keeps the first line as code when the split arrives first", async () => {
  const { editors, down } = await room(
    build.doc(build.p(build.text("black tea")), build.p(build.text("end"))),
  );
  const [a, b] = editors;
  const line = a?.blocks.list()[0];
  if (!a || !b || !line) throw new Error("Missing writer or line");
  down.add(0).add(1);
  a.blocks.turnInto(line.id, "codeBlock");
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("!", 10));
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText(">", 1));
  b.selection.set(6);
  b.tiptap.commands.splitBlock();
  down.delete(1);
  await pass(150);
  down.delete(0);
  await pass(150);
  for (const e of editors) expect(e.sync?.pending.getSnapshot()).toBe(0);
  expect(a.getJSON()).toEqual(b.getJSON());
  expect(a.getText()).toBe(">black\n\n tea!\n\nend");
  expect(a.blocks.list()[0]?.type).toBe("codeBlock");
});
