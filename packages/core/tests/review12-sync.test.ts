// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

async function writing(line: string) {
  const { editors, down } = await room(
    build.doc(build.p(build.text(line)), build.p(build.text("ok"))),
  );
  const [a, b] = editors;
  if (!a || !b) throw new Error("Missing writer");
  const agree = async () => {
    await pass(150);
    expect(a.getJSON()).toEqual(b.getJSON());
    for (const e of editors) expect(e.sync?.pending.getSnapshot()).toBe(0);
    return a.getText();
  };
  const selected = () => {
    const { doc, selection } = b.tiptap.state;
    return doc.textBetween(selection.from, selection.to);
  };
  return { a, b, down, agree, selected };
}

it("EC-SYN-44 changing the case of a line keeps a selection inside it from swallowing the whole line", async () => {
  const { a, b, down, agree, selected } = await writing("go and see");
  down.add(0).add(1);
  a.selection.set(1, 11);
  a.commands.insertText("GO AND SEE");
  b.selection.set(15);
  b.commands.insertText("!");
  b.selection.set(4, 7);
  expect(selected()).toBe("and");
  down.delete(0);
  await pass(150);
  down.delete(1);
  expect(await agree()).toBe("GO AND SEE\n\nok!");
  expect.soft(selected()).toBe("AND");
  b.commands.insertText("OR");
  expect(await agree()).toBe("GO OR SEE\n\nok!");
});

it("EC-SYN-44 pasting a word with punctuation preserves the selection of the word", async () => {
  const { a, b, agree, selected } = await writing("Call Sam");
  b.selection.set(6, 9);
  expect(selected()).toBe("Sam");
  a.selection.set(6, 9);
  a.commands.insertText("Sam!");
  expect(await agree()).toBe("Call Sam!\n\nok");
  expect.soft(selected()).toBe("Sam");
  b.commands.insertText("Jo");
  expect(await agree()).toBe("Call Jo!\n\nok");
});
