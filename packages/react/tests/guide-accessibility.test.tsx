import { build, type SatrainEditor } from "@satrain/core";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Editor } from "../src/index.ts";

const wait = (ms = 150): Promise<void> => act(() => new Promise<void>((ok) => setTimeout(ok, ms)));
async function open(props: Partial<React.ComponentProps<typeof Editor>>): Promise<SatrainEditor> {
  let editor: SatrainEditor | undefined;
  render(<Editor preset="blocks" {...props} onReady={(e) => (editor = e)} />);
  await wait();
  if (!editor) throw new Error("no editor");
  return editor;
}
const T = build.text;

describe("docs/guide/accessibility.md", () => {
  it("ariaLabel names the text; Esc and then Tab leave it", async () => {
    const editor = await open({
      ariaLabel: "Meeting notes",
      content: build.doc(build.p(T("a")), build.p(T("b"))),
    });
    const box = screen.getByRole("textbox", { name: "Meeting notes" });
    await act(async () => {
      editor.focus();
      editor.selection.set(5);
    });
    expect(fireEvent.keyDown(box, { key: "Tab" }), "Tab is taken").toBe(false);
    await act(async () => void fireEvent.keyDown(box, { key: "Escape" }));
    expect(fireEvent.keyDown(box, { key: "Tab" }), "the browser moves on").toBe(true);
  });

  it("diagnostics.a11y finds the four things the guide names, each with its block", async () => {
    const editor = await open({
      content: build.doc(
        build.h(1, T("One")),
        build.h(3, T("Skipped")),
        { type: "image", attrs: { src: "https://cdn.test/a.png" } },
        build.node(
          "table",
          {},
          build.node("tableRow", {}, build.node("tableCell", {}, build.p(T("x")))),
        ),
        build.p(T(" ", build.mark("link", { href: "https://example.com" }))),
      ),
    });
    const found = editor.diagnostics.a11y();
    expect(found.map((i) => i.code).sort()).toEqual([
      "alt-missing",
      "heading-skip",
      "link-empty",
      "table-header",
    ]);
    expect(found.every((i) => typeof i.blockId === "string")).toBe(true);
  });

  it("headings of an article start at level 2 when the levels say so", async () => {
    const editor = await open({
      preset: "article",
      features: { heading: { levels: [2, 3, 4] } },
    });
    await act(async () => void editor.commands.toggleHeading({ level: 1 }));
    expect(editor.getHTML()).not.toContain("<h1");
    await act(async () => editor.setContent("# Pasted", { contentType: "markdown" }));
    expect(editor.getHTML()).not.toContain("<h1");
    await act(async () => void editor.commands.toggleHeading({ level: 3 }));
    expect(editor.getText()).toContain("Pasted");
  });

  it('motion="reduce" marks the root', async () => {
    await open({ motion: "reduce" });
    expect(document.body.querySelector('[data-satrain-motion="reduce"]')).not.toBeNull();
  });
});
