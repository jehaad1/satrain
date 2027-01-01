// @vitest-environment jsdom
// The journal's code stays on its way here (see `setup-dom.ts`).
Reflect.set(globalThis, "satrainColdChunks", true);

import { expect, it, vi } from "vitest";
import {
  build,
  createEditor,
  createJournal,
  type JSONObject,
  memoryKeyValue,
} from "../src/index.ts";

const JOURNAL = "../src/journal/journal.ts";
const page = (words: string): JSONObject => build.doc(build.p(build.text(words)));

it("EC-STO-16 the journal's code does not arrive: the host is told, and later nothing found there is written over", async () => {
  const store = memoryKeyValue();
  await createJournal({ store, docId: "d" }).write(page("lost before a crash"));
  vi.doMock(JOURNAL, () => {
    throw new Error("no line");
  });
  const el = document.createElement("div");
  document.body.append(el);
  const editor = createEditor({ content: page("saved"), journal: { store, docId: "d" } });
  const notices: string[] = [];
  editor.on("notice", ({ code }) => notices.push(code));
  editor.mount(el);
  await vi.waitFor(() => expect(notices).toEqual(["journal.degraded"]));
  expect(editor.recovery.degraded).toBe(true);
  expect(editor.recovery.pending).toBeNull();

  vi.doUnmock(JOURNAL);
  vi.resetModules();
  editor.tiptap.commands.insertContent("new words ");
  await editor.recovery.flush();
  // It looks before it writes: what a crash left is offered first, and stays until it is taken or dismissed.
  expect(editor.recovery.pending).toMatchObject({ blocks: 1 });
  expect(notices).toEqual(["journal.degraded"]);
  expect(editor.recovery.degraded).toBe(false);
  await editor.recovery.discard();
  await editor.recovery.flush();
  const kept = await createJournal({ store, docId: "d" }).latest();
  expect(JSON.stringify(kept?.json)).toContain("new words");
  editor.destroy();
});
