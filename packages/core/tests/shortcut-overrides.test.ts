// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  build,
  createEditor,
  type EditorOptions,
  normalizeKey,
  type SatrainEditor,
} from "../src/index.ts";

let editor: SatrainEditor;
const open = (options: Partial<EditorOptions> = {}): SatrainEditor => {
  const host = document.createElement("div");
  document.body.append(host);
  editor = createEditor({
    preset: "document",
    content: build.doc(build.p(build.text("one")), build.p(build.text("two"))),
    ...options,
  });
  editor.mount(host);
  editor.focus("start");
  return editor;
};
afterEach(() => editor.destroy());

const isMac = (): boolean => editor.keymap.isMac;
/** Press a chord like `Mod-Shift-x`; `true` when the editor took it. */
const press = (chord: string): boolean => {
  const parts = chord.split("-");
  const key = parts.pop() ?? "";
  const event = new KeyboardEvent("keydown", {
    key: parts.includes("Shift") && key.length === 1 ? key.toUpperCase() : key,
    code: /^[a-z]$/.test(key) ? `Key${key.toUpperCase()}` : key,
    keyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0,
    ctrlKey: parts.includes("Ctrl") || (parts.includes("Mod") && !isMac()),
    metaKey: parts.includes("Mod") && isMac(),
    altKey: parts.includes("Alt"),
    shiftKey: parts.includes("Shift"),
    bubbles: true,
    cancelable: true,
  });
  editor.tiptap.view.dom.dispatchEvent(event);
  return event.defaultPrevented;
};
const count = (): number => editor.blocks.list().length;
const bold = (): boolean => {
  editor.commands.selectAll();
  return editor.isActive("bold");
};

describe("EC-KEY-01 · changed shortcuts", () => {
  it("the new key works and the old one stops", () => {
    open();
    editor.keymap.override("behaviors.duplicateBlock", ["Mod-Shift-y"]);
    press("Mod-d");
    expect(count()).toBe(2);
    expect(press("Mod-Shift-y")).toBe(true);
    expect(count()).toBe(3);
    editor.keymap.reset("behaviors.duplicateBlock");
    press("Mod-Shift-y");
    expect(count()).toBe(3);
    press("Mod-d");
    expect(count()).toBe(4);
  });

  it("no keys turn it off, and the browser's own bold does not come back", () => {
    open({ shortcuts: { "bold.toggleBold": false } });
    editor.commands.selectAll();
    expect(press("Mod-b")).toBe(true);
    expect(bold()).toBe(false);
  });

  it("options set them from the start, also in the order of several keys", () => {
    open({ shortcuts: { "heading.toggleHeading": ["Mod-Alt-7", "Mod-Alt-8"] } });
    press("Mod-Alt-8");
    expect(editor.isActive("heading", { level: 2 })).toBe(true);
    press("Mod-Alt-2");
    expect(editor.isActive("heading", { level: 2 })).toBe(true);
  });

  it("a key taken from another shortcut goes to the one that was changed", () => {
    open();
    editor.keymap.override("bold.toggleBold", ["Mod-i"]);
    editor.commands.selectAll();
    press("Mod-i");
    expect(editor.isActive("bold")).toBe(true);
    expect(editor.isActive("italic")).toBe(false);
    expect(editor.keymap.conflicts().map((c) => c.key)).toContain(normalizeKey("Mod-i", isMac()));
  });

  it("of two bindings of one key only the changed one rests", () => {
    open({
      content: build.doc(
        build.p(build.text("text")),
        build.node(
          "bulletList",
          {},
          build.node("listItem", {}, build.p(build.text("a"))),
          build.node("listItem", {}, build.p(build.text("b"))),
        ),
      ),
      shortcuts: { "behaviors.indent": false },
    });
    press("Tab");
    expect(editor.blocks.list()[0]?.attrs?.["indent"] ?? 0).toBe(0);
    editor.focus("end");
    press("Tab");
    expect(editor.getMarkdown().output).toMatch(/- a\n+\s+- b/);
  });

  it("hints follow, and an unknown id says where the ids are", () => {
    open();
    expect(editor.keymap.current("Mod-b")).toBe("Mod-b");
    editor.keymap.override("bold.toggleBold", ["Mod-Shift-y"]);
    expect(editor.keymap.current("Mod-b")).toBe("Mod-Shift-y");
    editor.keymap.override("bold.toggleBold", []);
    expect(editor.keymap.current("Mod-b")).toBeNull();
    expect(() => editor.keymap.override("nope", [])).toThrow(/nope/);
  });

  it("every key a feature binds is in the list, so each one can be changed", () => {
    open();
    const listed = new Set(
      editor.keymap.list().flatMap((b) => b.keys.map((k) => normalizeKey(k, isMac()))),
    );
    const missing: string[] = [];
    for (const extension of editor.tiptap.extensionManager.extensions) {
      const table: unknown = extension.config["addKeyboardShortcuts"];
      if (typeof table !== "function" || extension.name === "keymap") continue; // the engine's own defaults
      const context = { editor: editor.tiptap, options: extension.options, name: extension.name };
      // At an edge, and in a table, Mod and Alt with Backspace and Delete do what the keys alone do: no shortcut of its own.
      for (const key of Object.keys(table.call({ ...context, parent: null }) as object))
        if (!/^(Mod|Alt)-(Backspace|Delete)$/.test(key) && !listed.has(normalizeKey(key, isMac())))
          missing.push(`${extension.name}: ${key}`);
    }
    expect(missing).toEqual([]);
  });
});
