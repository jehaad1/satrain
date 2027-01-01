import { build, createEditor } from "@satrain/core";
import { expect, it } from "vitest";

// The first sample of docs/guide/testing.md, in plain Node with no setup.
it("adds a closing line", () => {
  const editor = createEditor({
    preset: "blocks",
    content: build.doc(build.p(build.text("Hello"))),
  });
  editor.blocks.insert({ type: "paragraph", text: "Bye" }, { endOf: "doc" });
  expect(editor.getText()).toContain("Bye");
  editor.destroy();
});
