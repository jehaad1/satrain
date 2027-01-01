// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build, createEditor } from "../src/index.ts";
import { normalizeKey } from "../src/registry/keymap/normalize.ts";

const open = (preset: "blocks" | "document" | "chat" | "comment") => {
  const e = createEditor({ preset, content: build.doc(build.p(build.text("word"))) });
  e.mount(document.body.appendChild(document.createElement("div")));
  return e;
};

it.each(["blocks", "document", "chat", "comment"] as const)(
  "EC-KEY-01 every shortcut that %s names has something that answers it",
  (preset) => {
    const e = open(preset);
    const { extensions } = e.tiptap.extensionManager;
    const answered = extensions.flatMap((one) => {
      const make: unknown = one.config["addKeyboardShortcuts"];
      if (typeof make !== "function") return [];
      const table: object = make.call({ ...one, editor: e.tiptap });
      return Object.keys(table).map((key) => normalizeKey(key, e.keymap.isMac));
    });
    const silent = e.keymap
      .list()
      .flatMap(({ id, keys }) => keys.map((key) => ({ id, key })))
      .filter(({ key }) => !answered.includes(normalizeKey(key, e.keymap.isMac)));
    expect(answered.length).toBeGreaterThan(5);
    expect(silent).toEqual([]);
    e.destroy();
  },
);

it.each([
  ["7", "orderedList"],
  ["8", "bulletList"],
  ["9", "taskList"],
])("EC-KEY-01 Mod-Shift-%s makes a list and takes it back", (digit, type) => {
  const e = open("blocks");
  const press = () =>
    e.tiptap.view.dom.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "(",
        code: `Digit${digit}`,
        keyCode: 48 + Number(digit),
        ctrlKey: !e.keymap.isMac,
        metaKey: e.keymap.isMac,
        shiftKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );
  press();
  expect(e.tiptap.state.doc.firstChild?.type.name).toBe(type);
  press();
  expect(e.tiptap.state.doc.firstChild?.type.name).toBe("paragraph");
  e.destroy();
});
