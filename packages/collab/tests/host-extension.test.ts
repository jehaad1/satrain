// @vitest-environment jsdom
import { build, createEditor, createKernelExtension } from "@satrain/core";
import { expect, it, onTestFinished } from "vitest";
import * as Y from "yjs";
import { yjsSync } from "../src/index.ts";

it("a page with a shortcut of the host opens next to Yjs, and its words are one step to undo", () => {
  const signature = createKernelExtension({
    name: "signature",
    plugins: () => [],
    commands: {
      insertSignature:
        () =>
        ({ commands }) =>
          commands.insertContent("Ada Lovelace"),
    },
    keys: { "Mod-Alt-s": "insertSignature" },
  });
  const doc = new Y.Doc();
  const seed = { creator: true, content: () => build.doc(build.p(build.text("Yours, "))) };
  const editor = createEditor({
    preset: "blocks",
    sync: yjsSync({ doc, seed }),
    extensions: [signature],
  });
  onTestFinished(() => editor.destroy());
  editor.mount(document.body.appendChild(document.createElement("div")));
  editor.selection.set(8);
  const mod = editor.keymap.isMac ? { metaKey: true } : { ctrlKey: true };
  const press = { key: "s", code: "KeyS", altKey: true, bubbles: true, cancelable: true, ...mod };
  editor.tiptap.view.dom.dispatchEvent(new KeyboardEvent("keydown", press));
  expect(editor.getText()).toBe("Yours, Ada Lovelace");
  expect(JSON.stringify(doc.toJSON())).toContain("Ada Lovelace");
  editor.commands.undo();
  expect(editor.getText()).toBe("Yours, ");
});
