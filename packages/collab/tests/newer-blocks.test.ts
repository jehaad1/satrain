// @vitest-environment jsdom
import {
  build,
  createContentEngine,
  createEditor,
  defineFeature,
  defineNestedEditorBlock,
  type EditorOptions,
  type JSONObject,
  openOtSync,
  type SatrainEditor,
} from "@satrain/core";
import { createMemoryAuthority } from "@satrain/core/engine";
import { mergeAttributes, Node } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { yjsSync } from "../src/index.ts";
import { sleep } from "./helpers.ts";

/** A block of the host, as docs/guide/custom-block.md writes it. */
const product = defineFeature({
  id: "product",
  group: "structure",
  nodes: ["product"],
  blockAttrs: { types: ["product"], keys: ["id"] },
  extensions: () => [
    Node.create({
      name: "product",
      group: "block",
      atom: true,
      addAttributes: () => ({ name: { default: "" } }),
      parseHTML: () => [{ tag: "div[data-product]" }],
      renderHTML: ({ HTMLAttributes }) => [
        "div",
        mergeAttributes(HTMLAttributes, { "data-product": "" }),
      ],
    }),
  ],
});
const card = defineNestedEditorBlock({
  id: "noteCard",
  storage: { kind: "attr" },
  editor: { preset: "comment" },
  label: "Card",
});
const extend = [product, card];
const page = (): JSONObject =>
  build.doc(build.p(build.text("one")), build.p(build.text("two", build.mark("highlight"))));

const open: SatrainEditor[] = [];
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});
function mount(options: EditorOptions): SatrainEditor {
  const editor = createEditor({ preset: "blocks", ...options });
  editor.mount(document.body.appendChild(document.createElement("div")));
  open.push(editor);
  return editor;
}
const json = (e: SatrainEditor): string => JSON.stringify(e.getJSON());
/** Writes as somebody would, also when the page should refuse it. */
function type(e: SatrainEditor, at: number, words: string): void {
  e.selection.set(at);
  e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(words));
}

describe("EC-SYN-04 · with Yjs, a page that does not know what a newer one wrote", () => {
  const docs = (): readonly [Y.Doc, Y.Doc] => {
    const [a, b] = [new Y.Doc(), new Y.Doc()];
    a.on("update", (u: Uint8Array, from: unknown) => from !== "far" && Y.applyUpdate(b, u, "far"));
    b.on("update", (u: Uint8Array, from: unknown) => from !== "far" && Y.applyUpdate(a, u, "far"));
    return [a, b];
  };
  const seed = { creator: true, content: page };

  it("blocks of the host reach everybody who has them, change and come back", async () => {
    const [a, b] = docs();
    const ada = mount({ extend, sync: yjsSync({ doc: a, seed }) });
    const bob = mount({ extend, sync: yjsSync({ doc: b }) });
    ada.selection.set(4);
    ada.commands.insertBlock("product", { name: "Lamp" });
    ada.commands.insertBlock("noteCard", { doc: build.doc(build.p(build.text("inner"))) });
    await sleep(30);
    expect(json(bob)).toBe(json(ada));
    expect(json(bob)).toContain("Lamp");
    expect(json(bob)).toContain("inner");
    expect(bob.mode).toBe("edit");
  });

  it.each(["is open already", "opens later"])(
    "one that %s: read-only, says why, deletes nothing",
    async (when) => {
      const [a, b] = docs();
      const ada = mount({ extend, sync: yjsSync({ doc: a, seed }) });
      const old = (): SatrainEditor => mount({ sync: yjsSync({ doc: b }) });
      const early = when === "is open already" ? old() : null;
      ada.selection.set(4);
      ada.commands.insertBlock("product", { name: "Lamp" });
      await sleep(30);
      const bob = early ?? old();
      await sleep(30);
      expect(bob.mode).toBe("readOnly");
      const before = json(ada);
      // Even a change that gets past the page's own guard is not written, or the block would go with it.
      bob.setMode("edit");
      type(bob, 1, "Bob ");
      await sleep(700);
      expect(json(ada)).toBe(before);
      type(ada, 1, "Ada ");
      await sleep(30);
      expect(json(ada)).toContain("Lamp");
      expect(json(ada)).toContain("Ada one");
    },
  );

  it("a mark it does not know is no less", async () => {
    const [a, b] = docs();
    const ada = mount({ extend, sync: yjsSync({ doc: a, seed }) });
    const bob = mount({ features: { highlight: false }, sync: yjsSync({ doc: b }) });
    await sleep(30);
    expect(bob.mode).toBe("readOnly");
    expect(bob.getText()).toContain("two");
    expect(json(ada)).toContain("highlight");
  });
});

describe("EC-SYN-04 · with steps, a page that opens later and does not know a block", () => {
  it("is read-only and says why: its words would land in a wrong line", async () => {
    const engine = createContentEngine({ preset: "blocks", extend });
    const authority = createMemoryAuthority(engine.compiled.schema, engine.load(page()).json);
    const errors: unknown[] = [];
    const join = async (clientId: string, options: EditorOptions): Promise<SatrainEditor> => {
      const onError = (e: unknown): void => void errors.push(e);
      return mount({
        ...options,
        sync: await openOtSync({ transport: authority, clientId, onError }),
      });
    };
    const ada = await join("ada", { extend });
    const cai = await join("cai", { extend });
    ada.selection.set(4);
    ada.commands.insertBlock("product", { name: "Lamp" });
    await sleep(50);
    expect(json(cai)).toBe(json(ada));
    expect(errors).toEqual([]);
    const bob = await join("bob", {});
    expect(bob.mode).toBe("readOnly");
    expect(bob.sync?.status.getSnapshot()).toBe("error");
    expect(errors).toMatchObject([{ code: "E_SCHEMA" }]);
    const before = json(ada);
    bob.setMode("edit");
    type(bob, bob.tiptap.state.doc.content.size - 1, "Bob");
    await sleep(100);
    expect(json(ada)).toBe(before);
  });
});
