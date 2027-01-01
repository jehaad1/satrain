import { build, defineNestedEditorBlock, LOCALES, type SatrainEditor } from "@satrain/core";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Editor, type EditorProps, type HostBlockItem } from "../src/index.ts";

const wait = (ms = 200): Promise<void> => act(() => new Promise<void>((ok) => setTimeout(ok, ms)));
async function open(props: EditorProps): Promise<SatrainEditor> {
  let editor: SatrainEditor | undefined;
  render(<Editor {...props} onReady={(e) => (editor = e)} />);
  await wait();
  if (!editor) throw new Error("no editor");
  return editor;
}
const options = (): string =>
  [...document.body.querySelectorAll('[role="option"]')].map((o) => o.textContent).join("|");
/** One key typed, the way the view takes it from the browser. */
function type(editor: SatrainEditor, text: string): void {
  const view = editor.tiptap.view;
  const { from, to } = view.state.selection;
  const insert = () => view.state.tr.insertText(text, from, to);
  if (!view.someProp("handleTextInput", (f) => f(view, from, to, text, insert)))
    view.dispatch(insert());
}
const mod = /Mac/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true };

/** The items of docs/recipes/customize.md. */
const signature: HostBlockItem = {
  id: "signature",
  title: "Signature",
  icon: "sparkles",
  group: "text",
  run: (e) => e.commands.insertText("Ada Lovelace"),
};

describe("docs/recipes/customize.md", () => {
  it("a row added to the slash menu is there and in the command palette; toc is gone", async () => {
    const editor = await open({
      preset: "blocks",
      toolbar: [
        "bold",
        "italic",
        "|",
        { id: "signature", label: "Signature", icon: "sparkles", run: signature.run },
      ],
      ui: {
        slash: { add: [signature], remove: ["toc"], order: ["lists", "text"] },
        palette: {
          add: [{ id: "publish", label: "Publish", group: "custom", run: () => undefined }],
        },
      },
    });
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Signature" })));
    expect(editor.getText()).toContain("Ada Lovelace");

    await act(async () => {
      editor.focus();
      editor.commands.splitBlock();
      type(editor, "/");
    });
    await wait();
    expect(options()).toContain("Signature");
    expect(options()).not.toMatch(/table of contents/i);
    const box = screen.getByRole("textbox");
    await act(async () => void fireEvent.keyDown(box, { key: "Escape" }));
    await act(async () => void fireEvent.keyDown(box, { key: "k", altKey: true, ...mod }));
    await wait(500);
    expect(options()).toContain("Publish");
    expect(options()).toContain("Signature");
  });

  it("tokens, slots and class names", async () => {
    await open({
      preset: "blocks",
      style: { "--satrain-accent": "#0b6e55" } as React.CSSProperties,
      classNames: { content: "mine-content" },
      slots: { header: <p>above</p>, footer: (e) => <p>{e.stats().words} words</p> },
    });
    expect(document.body.querySelector<HTMLElement>("[style*='--satrain-accent']")).not.toBeNull();
    expect(document.body.querySelector(".mine-content")).not.toBeNull();
    expect(screen.getByText("above")).toBeTruthy();
    expect(screen.getByText("0 words")).toBeTruthy();
  });

  it("keeps the hint for later blocks separate from the empty document in Arabic", async () => {
    const locale = {
      ...LOCALES.ar,
      messages: {
        ...LOCALES.ar.messages,
        "editor.placeholder": "يومياتي",
        "editor.blockPlaceholder": "أضف فقرة",
      },
    };
    const editor = await open({ locale });
    const hint = () =>
      editor.tiptap.view.dom.querySelector("[data-placeholder]")?.getAttribute("data-placeholder");
    expect(hint()).toBe("يومياتي");
    await act(async () => {
      editor.commands.insertText("اليوم");
      editor.commands.splitBlock();
    });
    expect(hint()).toBe("أضف فقرة");
  });

  it('the words sample shows "Dear diary" in the empty editor', async () => {
    const english = LOCALES["en"] as NonNullable<(typeof LOCALES)["en"]>;
    const words = {
      ...english,
      messages: { ...english.messages, "editor.placeholder": "Dear diary" },
    };
    await open({ locale: words });
    expect(
      document.body.querySelector("[data-placeholder]")?.getAttribute("data-placeholder"),
    ).toBe("Dear diary");
  });

  it("the block of your own holds the document it was inserted with", async () => {
    const recipeCard = defineNestedEditorBlock({
      id: "recipeCard",
      storage: { kind: "attr" },
      editor: { preset: "comment" },
      label: "Recipe",
    });
    const editor = await open({ preset: "blocks", extend: [recipeCard] });
    const doc = build.doc(build.p(build.text("two eggs")));
    await act(async () => void editor.commands.insertBlock("recipeCard", { doc }));
    await wait(800);
    expect(JSON.stringify(editor.getJSON())).toContain("two eggs");
    expect(document.body.textContent).toContain("two eggs");
  });
});
