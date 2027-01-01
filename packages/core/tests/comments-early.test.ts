// @vitest-environment jsdom
// What saves comments stays on its way here (see `setup-dom.ts`).
Reflect.set(globalThis, "satrainColdChunks", true);

import { expect, it } from "vitest";
import { commentSaving } from "../src/comments/api.ts";
import { build, createEditor, createMemoryCommentStore } from "../src/index.ts";

it("EC-CMT-10 a comment is about the words chosen when it was sent, not those chosen while its code comes", async () => {
  const comments = createMemoryCommentStore({ user: { id: "ada", name: "Ada" } });
  const editor = createEditor({
    preset: "blocks",
    content: build.doc(build.p(build.text("hello brave new world"))),
    comments,
  });
  const el = document.createElement("div");
  document.body.append(el);
  editor.mount(el);
  editor.tiptap.commands.setTextSelection({ from: 7, to: 12 });
  expect(commentSaving.peek()).toBeNull();
  const saved = editor.comments.create(build.doc(build.p(build.text("Why?"))));
  editor.tiptap.commands.setTextSelection(1);
  editor.tiptap.commands.insertContent("INSERTED ");
  const made = await saved;
  const at = made.ok ? editor.comments.rangeOf(made.value.id) : null;
  expect(editor.tiptap.state.doc.textBetween(at?.from ?? 0, at?.to ?? 0)).toBe("brave");
  editor.destroy();
});
