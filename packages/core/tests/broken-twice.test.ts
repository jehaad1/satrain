// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

it("EC-SYN-79 a line broken twice is not written once more when the other made it code", async () => {
  for (const order of [
    [0, 1],
    [1, 0],
  ]) {
    const { editors, down } = await room(build.doc(build.p(build.text("one x two")), build.p()));
    const [a, b] = editors;
    const first = a?.blocks.list()[0];
    if (!a || !b || !first) throw new Error("Missing editor or block");
    down.add(0).add(1);
    a.blocks.turnInto(first.id, "codeBlock");
    a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("]", 10));
    a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("[", 1));
    b.tiptap.view.dispatch(b.tiptap.state.tr.split(2));
    b.tiptap.view.dispatch(b.tiptap.state.tr.insertText("dog", 4));
    b.tiptap.view.dispatch(b.tiptap.state.tr.insertText("cat", 1));
    b.tiptap.view.dispatch(b.tiptap.state.tr.split(4));
    for (const i of order) {
      down.delete(i);
      await pass(300);
    }
    expect(a.getJSON()).toEqual(b.getJSON());
    expect(a.getText().replace(/[[\]]/g, "").trimEnd()).toBe("cat\n\no\n\ndogne x two");
    expect(a.getText().match(/[[\]]/g)).toHaveLength(2);
    for (const e of editors) e.destroy();
  }
});
