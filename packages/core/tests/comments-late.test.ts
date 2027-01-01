// @vitest-environment jsdom
// What saves comments stays on its way here (see `setup-dom.ts`).
Reflect.set(globalThis, "satrainColdChunks", true);

import { afterEach, expect, it, vi } from "vitest";
import { build, createEditor, createMemoryCommentStore } from "../src/index.ts";

const SAVE = "../src/comments/save.ts";
const says = build.doc(build.p(build.text("Why?")));
afterEach(() => vi.doUnmock(SAVE));

it("EC-CMT-10 without a line a comment is refused with a reason, and saved when it is asked for again", async () => {
  vi.doMock(SAVE, () => {
    throw new Error("no line");
  });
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
  const refused = await editor.comments.create(says);
  expect(refused.ok ? null : refused.error.code).toBe("E_STORE");
  expect(comments.threads.getSnapshot()).toHaveLength(0);
  vi.doUnmock(SAVE);
  expect((await editor.comments.create(says)).ok).toBe(true);
  editor.destroy();
});
