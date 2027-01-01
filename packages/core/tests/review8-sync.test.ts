// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build, type JSONObject } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

const mention = { type: "mention", attrs: { targetId: "m", label: "M", kind: "user" } };
const x = { type: "mathInline", attrs: { latex: "x" } };

async function merge(text: string, parts: (JSONObject | string)[], expected: string) {
  const { editors, down } = await room(build.doc(build.p(build.text(text))));
  const [a, b] = editors;
  const first = a?.blocks.list()[0];
  if (!a || !b || !first) throw new Error("Missing editor or block");
  down.add(0);
  down.add(1);
  a.blocks.turnInto(first.id, "codeBlock");
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("!", text.length + 1));
  a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("^", 1));
  b.selection.set(text.length);
  for (const part of parts) {
    if (typeof part === "string") b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(part));
    else b.tiptap.commands.insertContent(part);
  }
  expect(b.getText()).toBe(expected);
  for (const i of [0, 1]) {
    down.delete(i);
    await pass(300);
  }
  for (const e of editors) {
    expect(e.sync?.pending.getSnapshot()).toBe(0);
    expect(e.getJSON()).toEqual(a.getJSON());
  }
  expect(a.getText()).toBe(`^${expected}!`);
}

it("EC-SYN-79 a repeated final punctuation mark leaves room for the other writer's mentions", async () => {
  await merge("Hi!", [" ", mention, mention], "Hi @M@M!");
});

it("EC-SYN-79 identical formulas stay on opposite sides of the plus sign", async () => {
  await merge("=x", ["2", x, " + ", x], "=2x + xx");
});
