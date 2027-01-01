import { describe, expect, it } from "vitest";
import { build, createEditor } from "../src/index.ts";

describe("packages/core/README.md", () => {
  it("the first sample, line by line", () => {
    const editor = createEditor({
      preset: "blocks",
      features: { heading: { levels: [1, 2, 3] }, history: false },
      content: build.doc(
        build.h(1, build.text("Hello")),
        build.p(build.text("مرحبا", build.marks.bold())),
      ),
    });
    editor.commands.toggleBold();
    editor.blocks.insert({ type: "paragraph", text: "x" }, { endOf: "doc" });
    editor.search.setQuery({ term: "محمد" });
    editor.agent.applyOperations([{ op: "replace_text", find: "x", replace: "y" }]);
    expect(editor.blocks.list().map((b) => b.type)).toEqual(["heading", "paragraph", "paragraph"]);
    expect(editor.getText()).toMatch(/y$/);
    expect(editor.getJSON()["type"]).toBe("doc");
    expect(editor.getHTML()).toContain("<h1");
    expect(editor.getMarkdown().output).toContain("# Hello");
    expect(editor.getMarkdown().report.losses).toEqual([]);
    editor.destroy();
  });

  it("operations are all or nothing", () => {
    const editor = createEditor({ content: build.doc(build.p(build.text("keep x"))) });
    const before = editor.getJSON();
    const result = editor.agent.applyOperations([
      { op: "replace_text", find: "x", replace: "y" },
      { op: "delete_block", id: "no-such-block" } as never,
    ]);
    expect(result.committed).toBe(false);
    expect(editor.getJSON()).toEqual(before);
    editor.destroy();
  });
});
