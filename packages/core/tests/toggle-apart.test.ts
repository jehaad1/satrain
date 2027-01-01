// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject } from "../src/index.ts";

/** Backspace at the start of the title. */
function apart(title: string, ...inside: JSONObject[]) {
  const editor = createEditor({
    preset: "blocks",
    content: build.doc(
      build.node(
        "toggle",
        { dir: "rtl", backgroundColor: "yellow" },
        build.node("toggleSummary", {}, ...(title ? [build.text(title)] : [])),
        build.node("toggleContent", {}, ...inside),
      ),
    ),
  });
  editor.mount(document.createElement("div"));
  const id: unknown = editor.tiptap.state.doc.firstChild?.attrs["id"];
  editor.selection.set(2);
  editor.tiptap.commands.keyboardShortcut("Backspace");
  const { doc } = editor.tiptap.state;
  editor.destroy();
  return { id, doc, kinds: doc.children.map((node) => node.type.name) };
}

describe("EC-CON-02 · Backspace at the start of a toggle's title", () => {
  it("what is inside stays, also when it is only a picture or a divider", () => {
    const image = build.node("image", { src: "https://example.com/a.png" });
    expect(apart("title", image).kinds).toEqual(["paragraph", "image"]);
    expect(apart("title", build.node("divider", {})).kinds).toEqual(["paragraph", "divider"]);
    expect(apart("title", build.p(build.text("in it"))).kinds).toEqual(["paragraph", "paragraph"]);
    expect(apart("title", build.p()).kinds).toEqual(["paragraph"]);
    expect(apart("", build.p()).kinds).toEqual(["paragraph"]);
  });

  it("the line is the toggle it was: its id, its color and its direction", () => {
    const { id, doc } = apart("title", build.p());
    expect(doc.firstChild?.textContent).toBe("title");
    expect(doc.firstChild?.attrs).toMatchObject({ id, dir: "rtl", backgroundColor: "yellow" });
  });
});
