// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryAuthority } from "../src/engine.ts";
import {
  build,
  createContentEngine,
  createEditor,
  createKernelExtension,
  type EditorOptions,
  openOtSync,
  type SatrainEditor,
} from "../src/index.ts";

/** A small extension of the host, as docs/guide/keyboard.md writes it. */
const inserts = (name: string, words: string, key: string) =>
  createKernelExtension({
    name,
    plugins: () => [],
    commands: {
      [name]:
        () =>
        ({ commands }) =>
          commands.insertContent(words),
    },
    keys: { [key]: name },
  });
const ada = inserts("ada", "Ada", "Mod-Alt-s");
const bob = inserts("bob", "Bob", "Mod-Alt-j");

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
const chord = (e: SatrainEditor, key: string) => ({
  key,
  code: `Key${key.toUpperCase()}`,
  altKey: true,
  metaKey: e.keymap.isMac,
  ctrlKey: !e.keymap.isMac,
});
const press = (e: SatrainEditor, key: string): void => {
  const event = new KeyboardEvent("keydown", { ...chord(e, key), bubbles: true, cancelable: true });
  e.tiptap.view.dom.dispatchEvent(event);
};

describe("extensions of the host", () => {
  it("two of them live in one editor, each with its key and its undo step", () => {
    const e = mount({ extensions: [ada, bob] });
    press(e, "s");
    press(e, "j");
    expect(e.getText()).toBe("AdaBob");
    e.commands.undo();
    e.commands.undo();
    expect(e.getText()).toBe("");
  });

  it("one next to shared editing: the page opens, the key works, everybody gets the words", async () => {
    const engine = createContentEngine({ preset: "blocks" });
    const first = engine.load(build.doc(build.p(build.text("x")))).json;
    const authority = createMemoryAuthority(engine.compiled.schema, first);
    const join = async (clientId: string) =>
      mount({ sync: await openOtSync({ transport: authority, clientId }), extensions: [ada] });
    const [one, two] = [await join("one"), await join("two")];
    press(one, "s");
    await vi.waitFor(() => expect(two.getText()).toContain("Ada"));
    one.commands.undo();
    await vi.waitFor(() => expect(two.getText()).toBe("x"));
  });

  it("explainKey and the keymap know them by their own names", () => {
    const e = mount({ extensions: [ada, bob] });
    expect(e.diagnostics.explainKey(chord(e, "s")).winner.by).toBe("ada.ada");
    expect(e.keymap.list().map((b) => b.id)).toEqual(
      expect.arrayContaining(["ada.ada", "bob.bob"]),
    );
    const off = mount({ extensions: [ada], shortcuts: { "ada.ada": false } });
    press(off, "s");
    expect(off.getText()).toBe("");
  });
});
