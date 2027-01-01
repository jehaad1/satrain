import { build, createContentEngine, defineFeature, type SatrainEditor } from "@satrain/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { mergeAttributes, Node } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import {
  Editor,
  EditorContent,
  EditorProvider,
  useActiveState,
  useCreateEditor,
  useEditor,
} from "../src/index.ts";
import { Content } from "../src/ssr.ts";

/** The block of docs/guide/custom-block.md, word for word. */
const product = defineFeature({
  id: "product",
  group: "structure",
  nodes: ["product"],
  blockAttrs: { types: ["product"], keys: ["id"] },
  sanitize: {
    nodes: {
      product: (attrs) => ({ ...attrs, name: String(attrs["name"] ?? "").slice(0, 200) }),
    },
  },
  extensions: () => [
    Node.create({
      name: "product",
      group: "block",
      atom: true,
      addAttributes: () => ({
        name: {
          default: "",
          parseHTML: (element) => element.getAttribute("data-name") ?? "",
          renderHTML: (attrs) => ({ "data-name": attrs["name"] }),
        },
      }),
      parseHTML: () => [{ tag: "div[data-product]" }],
      renderHTML: ({ node, HTMLAttributes }) => [
        "div",
        mergeAttributes(HTMLAttributes, { "data-product": "" }),
        String(node.attrs["name"]),
      ],
      renderMarkdown: (node) => `**${String(node.attrs?.["name"] ?? "")}**`,
    }),
  ],
});
const extend = [product];

let container: HTMLElement;
async function mount(props: Partial<React.ComponentProps<typeof Editor>>): Promise<SatrainEditor> {
  let editor: SatrainEditor | undefined;
  ({ container } = render(<Editor preset="blocks" {...props} onReady={(e) => (editor = e)} />));
  await screen.findByRole("textbox");
  await waitFor(() => expect(editor).toBeDefined());
  if (!editor) throw new Error("no editor");
  return editor;
}

describe("the guide about a block of your own", () => {
  it("inserted, drawn, undone, and the same after JSON, HTML and Markdown", async () => {
    const editor = await mount({ extend, content: build.doc(build.p(build.text("Before"))) });
    editor.selection.set(3);
    expect(editor.commands.insertBlock("product", { name: "Lamp" })).toBe(true);
    const drawn = container.querySelector("[data-product]");
    expect(drawn?.textContent).toBe("Lamp");
    const block = editor.blocks.list().find((b) => b.type === "product");
    expect(block?.id).toBeTruthy();
    const json = editor.getJSON();
    const html = editor.getHTML();
    expect(html).toContain('data-name="Lamp"');
    expect(editor.getMarkdown().output).toContain("**Lamp**");
    editor.commands.undo();
    expect(container.querySelector("[data-product]")).toBeNull();
    editor.commands.redo();
    expect(container.querySelector("[data-product]")).not.toBeNull();
    cleanup();

    const again = await mount({ extend, content: json });
    expect(again.getJSON()).toEqual(json);
    again.setContent(html, { contentType: "html" });
    expect(again.getHTML()).toContain('data-name="Lamp"');
  });

  it("<Content> and a content engine on a server draw it; without the feature it goes and is named", async () => {
    const doc = build.doc(build.p(build.text("Before")), {
      type: "product",
      attrs: { id: "aaaaaaaaaaaa", name: "x".repeat(500) },
    } as never);
    const engine = createContentEngine({ preset: "blocks", extend });
    const loaded = engine.load(doc);
    expect(loaded.issues.map((i) => i.message)).toEqual(["Adjusted product.name."]);
    expect(JSON.stringify(loaded.json)).toContain(`"${"x".repeat(200)}"`);
    const page = render(<Content content={doc} engine={engine} />);
    expect(page.container.querySelector("[data-product]")?.textContent).toHaveLength(200);
    cleanup();
    const issues: unknown[] = [];
    await mount({ content: doc, onLoadIssues: (i) => issues.push(i) });
    expect(JSON.stringify(issues)).toContain("product");
  });

  it("is turned off like any other feature", async () => {
    const editor = await mount({ extend, features: { product: false } as never });
    expect(editor.commands.insertBlock("product", { name: "Lamp" })).toBe(false);
  });
});

describe("the guide about features and a whole interface", () => {
  it("levels of headings, a feature turned off, one turned on", async () => {
    const editor = await mount({
      features: { video: false, heading: { levels: [1, 2, 3] }, fontFamily: true },
    });
    expect(editor.can.setHeading?.(4) ?? false).toBe(false);
    expect(editor.commands.insertBlock("video", { src: "https://a.test/v.mp4" })).toBe(false);
  });

  it("a button and the words, without the editor's own interface", async () => {
    let made: SatrainEditor | undefined;
    function BoldButton() {
      const editor = useEditor();
      made = editor;
      const on = useActiveState().marks.includes("bold");
      return (
        <button type="button" aria-pressed={on} onClick={() => editor.commands.toggleBold()}>
          Bold
        </button>
      );
    }
    function Page() {
      const editor = useCreateEditor({ preset: "article" });
      return (
        <EditorProvider editor={editor}>
          <BoldButton />
          <EditorContent editor={editor} />
        </EditorProvider>
      );
    }
    render(<Page />);
    const button = await screen.findByRole("button", { name: "Bold" });
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute("aria-pressed")).toBe("true"));
    made?.commands.insertText("Hi");
    expect(made?.getHTML()).toMatch(/<strong[^>]*>Hi<\/strong>/);
  });
});
