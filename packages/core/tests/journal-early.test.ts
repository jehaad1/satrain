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
import { journalCode } from "../src/journal/wire.ts";

const page = (words: string): JSONObject => build.doc(build.p(build.text(words)));

it("EC-STO-16 what happens before the journal's code is here counts: words of an editor that went, and a save", async () => {
  const store = memoryKeyValue();
  const kept = async (docId: string): Promise<string> =>
    JSON.stringify((await createJournal({ store, docId }).latest())?.json ?? null);
  await createJournal({ store, docId: "saved" }).write(page("older"));
  const open = (docId: string) => {
    const editor = createEditor({ content: page("as loaded"), journal: { store, docId } });
    const el = document.createElement("div");
    document.body.append(el);
    editor.mount(el);
    return editor;
  };
  const gone = open("gone");
  const saved = open("saved");
  const pristine = open("pristine");
  gone.tiptap.commands.insertContent("the last words ");
  gone.destroy();
  saved.tiptap.commands.insertContent("more ");
  saved.markSaved();
  pristine.destroy();
  expect(journalCode.peek()).toBeNull();

  await vi.waitFor(async () => expect(await kept("gone")).toContain("the last words"));
  await vi.waitFor(async () => expect(await kept("saved")).toBe("null"));
  await saved.recovery.flush();
  expect(saved.recovery.pending).toBeNull();
  expect(await kept("pristine")).toBe("null");
  saved.destroy();
});
