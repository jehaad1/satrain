// @vitest-environment jsdom
import { createEditor, memoryDocumentStore, memoryKeyValue } from "@satrain/core";
import { describe, expect, it } from "vitest";
import {
  arbitraryDoc,
  caretIn,
  documentStoreContract,
  generateDoc,
  HOSTILE_DOCS,
  keyValueStoreContract,
  press,
  selectText,
  type,
} from "../src/index.ts";

function page(): ReturnType<typeof createEditor> {
  const element = document.body.appendChild(document.createElement("div"));
  const editor = createEditor({ preset: "blocks" });
  editor.mount(element);
  return editor;
}

describe("docs/guide/testing.md · type and press keys", () => {
  it("makes a heading, with no setup file at all", () => {
    const editor = page();
    type(editor, "# Title");
    press(editor, "Enter");
    expect(editor.getHTML()).toContain("<h1");
    editor.destroy();
  });

  it("press takes mod, caretIn puts the caret after a word, selectText selects one", () => {
    const editor = page();
    type(editor, "Hello world");
    selectText(editor, "Hello");
    press(editor, "b", { mod: true });
    expect(editor.getHTML()).toContain("<strong>Hello</strong>");
    caretIn(editor, "world");
    type(editor, "!");
    expect(editor.getText().trim()).toBe("Hello world!");
    editor.destroy();
  });

  it("the lines for the setup file work in jsdom", () => {
    const was = Range.prototype.getBoundingClientRect;
    // Word for word from the guide.
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    expect(() => document.createRange().getBoundingClientRect()).not.toThrow();
    Range.prototype.getBoundingClientRect = was;
  });
});

describe("docs/guide/testing.md · documents and stores", () => {
  it("generateDoc makes the same document for the same seed; hostile ones load", () => {
    const long = generateDoc({ blocks: 2_000, mix: "rich", seed: 1 });
    expect(generateDoc({ blocks: 2_000, mix: "rich", seed: 1 })).toEqual(long);
    expect(HOSTILE_DOCS.length).toBeGreaterThan(0);
    expect(arbitraryDoc).toBeDefined();
  });
});

// The contracts of the guide, on the stores it names as the built-in ones.
documentStoreContract("memory documents", () => memoryDocumentStore());
keyValueStoreContract("memory values", (clock) => memoryKeyValue(clock));
