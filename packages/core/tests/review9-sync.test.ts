// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build } from "../src/index.ts";
import { Fragment, Slice } from "../src/kernel/index.ts";
import { pass, room } from "./sync-room.ts";

const mention = { type: "mention", attrs: { targetId: "ada", label: "Ada", kind: "user" } };

async function together() {
  const { editors, down } = await room(build.doc(build.p(build.text("ab"))));
  const [a, b] = editors;
  const first = a?.blocks.list()[0];
  if (!a || !b || !first) throw new Error("Missing writer or line");
  down.add(0).add(1);
  a.blocks.turnInto(first.id, "codeBlock");
  b.selection.set(2);
  const agree = async () => {
    await pass(300);
    for (const e of editors) expect(e.sync?.pending.getSnapshot()).toBe(0);
    expect(a.getJSON()).toEqual(b.getJSON());
    return a.getText();
  };
  const join = async () => {
    down.delete(0);
    await pass(300);
    down.delete(1);
    return agree();
  };
  return { a, b, join, agree };
}

it("EC-SYN-79 editing a pasted word after a mention leaves the name intact when the line becomes code", async () => {
  const { b, join } = await together();
  b.tiptap.commands.insertContent([mention, build.text(" cat")]);
  b.tiptap.view.dispatch(b.tiptap.state.tr.insertText("X", 5));
  expect(b.getText()).toBe("a@Ada cXatb");
  expect(await join()).toBe("a@Ada cXatb");
});

it("EC-SYN-86 undo removes the whole mention when the line becomes code", async () => {
  const { b, join, agree } = await together();
  b.tiptap.commands.insertContent(mention);
  expect(await join()).toBe("a@Adab");
  b.commands.undo();
  expect.soft(await agree()).toBe("ab");
  b.commands.redo();
  expect(await agree()).toBe("a@Adab");
});

it("EC-SYN-86 typing after a converted mention stays after the name", async () => {
  const { b, join, agree } = await together();
  b.tiptap.commands.insertContent(mention);
  expect(b.tiptap.state.selection.from).toBe(3);
  expect(await join()).toBe("a@Adab");
  b.tiptap.view.dispatch(b.tiptap.state.tr.insertText("!"));
  expect(await agree()).toBe("a@Ada!b");
});

it("EC-SYN-79 a two-line paste into a line that becomes code keeps the original ending once", async () => {
  const { a, b, join } = await together();
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("!", 3).insertText(">", 1));
  const { schema, tr } = b.tiptap.state;
  const lines = Fragment.from([
    schema.node("paragraph", {}, schema.text("cat", [schema.mark("bold")])),
    schema.node("paragraph", {}, schema.text("dog")),
  ]);
  b.tiptap.view.dispatch(tr.replaceSelection(new Slice(lines, 1, 1)));
  expect(b.getText()).toBe("acat\n\ndogb");
  expect(await join()).toBe(">acat\n\ndogb!");
});

it("EC-SYN-86 replacing a selection after a converted mention changes only the selected word", async () => {
  const { b, join, agree } = await together();
  b.tiptap.commands.insertContent([mention, build.text(" cat")]);
  b.selection.set(4, 7);
  expect(b.tiptap.state.doc.textBetween(4, 7)).toBe("cat");
  expect(await join()).toBe("a@Ada catb");
  b.tiptap.view.dispatch(b.tiptap.state.tr.insertText("dog"));
  expect(await agree()).toBe("a@Ada dogb");
});

it("EC-SYN-85 a line I broke while the other made it code and wrote at both its ends is on the page once", async () => {
  const { editors, down } = await room(build.doc(build.p(build.text("one x two"))));
  const [a, b] = editors;
  const first = a?.blocks.list()[0];
  if (!a || !b || !first) throw new Error("Missing writer or line");
  down.add(0).add(1);
  a.blocks.turnInto(first.id, "codeBlock");
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("]", 10).insertText("[", 1));
  const { schema, tr } = b.tiptap.state;
  const lines = ["cat", "dog"].map((words) => schema.node("paragraph", {}, schema.text(words)));
  b.tiptap.view.dispatch(tr.replace(1, 1, new Slice(Fragment.from(lines), 1, 1)));
  down.delete(1);
  await pass(300);
  down.delete(0);
  await pass(300);
  expect(a.getText()).toBe("cat\n\ndog[one x two]");
  expect(a.blocks.list().map((block) => block.type)).toEqual(["codeBlock", "paragraph"]);
  expect(b.getJSON()).toEqual(a.getJSON());
});
