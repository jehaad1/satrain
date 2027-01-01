// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryAuthority } from "../src/engine.ts";
import {
  build,
  createContentEngine,
  createEditor,
  openOtSync,
  type SatrainEditor,
} from "../src/index.ts";
import { EditorState } from "../src/kernel/index.ts";
import { follow } from "../src/sync/follow.ts";
import { createLetterIds } from "../src/sync/letter-ids.ts";

/** One or two letters are not enough to know them again by themselves: the line they are in says which ones they are. */
const engine = createContentEngine({ preset: "blocks" });
const { doc, p, text } = build;
const open: SatrainEditor[] = [];
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
  vi.useRealTimers();
});

async function two(): Promise<{
  readonly ada: SatrainEditor;
  readonly bob: SatrainEditor;
  readonly settle: () => Promise<void>;
}> {
  const page = engine.load(doc(p(text("first words")), p(text("last words")), p())).json;
  const authority = createMemoryAuthority(engine.compiled.schema, page);
  const join = async (clientId: string): Promise<SatrainEditor> => {
    const sync = await openOtSync({ transport: authority, clientId, retryMs: { min: 2, max: 8 } });
    const editor = createEditor({ preset: "blocks", sync });
    const el = document.createElement("div");
    document.body.append(el);
    editor.mount(el);
    open.push(editor);
    return editor;
  };
  const [ada, bob] = [await join("ada"), await join("bob")];
  const settle = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(900);
    expect(JSON.stringify(bob.getJSON())).toBe(JSON.stringify(ada.getJSON()));
  };
  await settle();
  return { ada, bob, settle };
}
async function writeTwo(bob: SatrainEditor, settle: () => Promise<void>): Promise<void> {
  const { view } = bob.tiptap;
  for (const letter of ["一", "丁"]) view.dispatch(view.state.tr.insertText(letter));
  await settle();
}
const caretAt = (e: SatrainEditor, words: string, offset: number): void =>
  e.tiptap.state.doc.descendants((node, pos) => {
    if (node.isTextblock && node.textContent.includes(words))
      e.tiptap.commands.setTextSelection(pos + 1 + offset);
  });
const linesOf = (e: SatrainEditor): readonly string[] => e.blocks.list().map((block) => block.text);

describe("EC-UND-36 · two letters that went and came back, in a line that is moved (steps)", () => {
  it("are not taken away by the undo of who moved it", async () => {
    const { ada, bob, settle } = await two();
    caretAt(bob, "first", 7);
    await writeTwo(bob, settle);
    const [first, last] = ada.blocks.list().filter((block) => block.text !== "");
    if (first && last) ada.blocks.move(first.id, { after: last.id });
    await settle();
    bob.commands.undo();
    await settle();
    bob.commands.redo();
    await settle();
    ada.commands.undo();
    await settle();
    caretAt(bob, "first", 13);
    bob.tiptap.commands.deleteRange({
      from: bob.tiptap.state.selection.from - 1,
      to: bob.tiptap.state.selection.from,
    });
    if (last) bob.blocks.remove(last.id);
    await settle();
    ada.commands.redo();
    await settle();
    caretAt(bob, "first", 8);
    bob.tiptap.commands.keyboardShortcut("Enter");
    await settle();
    ada.commands.undo();
    await settle();
    expect(linesOf(ada).join("")).toContain("first w一丁ord");
  });
  it("are the ones that stood there, when an undo writes the very line of before", () => {
    const { schema } = engine.compiled;
    const line = (id: string, words: string) =>
      schema.nodeFromJSON({ type: "paragraph", attrs: { id }, content: [text(words)] });
    const [old, now, other] = [line("a", "first 一丁"), line("a", "first 一丁"), line("b", "last")];
    const ids = createLetterIds();
    const letters = ids.of(old);
    // Bob took the two away and brought them back.
    const again = letters.map((id, i) => (i < 6 ? id : ids.fresh()));
    ids.name(now, again);
    const { tr } = EditorState.create({ doc: schema.node("doc", null, [now, other]) });
    tr.delete(0, now.nodeSize).insert(other.nodeSize, old);
    const { wrote, took } = follow(ids, tr, [], true);
    expect({ wrote, took }).toEqual({ wrote: [], took: [] });
    expect(ids.of(old)).toEqual(again);
  });
  it("keep the caret behind them", async () => {
    const { ada, bob, settle } = await two();
    bob.tiptap.commands.setTextSelection(bob.tiptap.state.doc.content.size - 1);
    await writeTwo(bob, settle);
    caretAt(ada, "一丁", 0);
    const { from } = ada.tiptap.state.selection;
    ada.tiptap.commands.deleteRange({ from, to: from + 2 });
    await settle();
    ada.commands.undo();
    await settle();
    caretAt(bob, "一丁", 2);
    caretAt(ada, "一丁", 0);
    ada.commands.moveBlockUp();
    await settle();
    expect(linesOf(bob)).toEqual(["first words", "一丁", "last words"]);
    expect(bob.tiptap.state.selection.$head.parentOffset).toBe(2);
    expect(bob.tiptap.state.selection.$head.parent.textContent).toBe("一丁");
  });
  it("keep the caret behind them, when two lines that were joined come apart again", async () => {
    const { ada, bob, settle } = await two();
    const [first, last] = ada.blocks.list().map((_, i) => {
      let at = 0;
      ada.tiptap.state.doc.forEach((_node, offset, k) => {
        if (k === i) at = offset + 1;
      });
      return at;
    });
    ada.tiptap.commands.deleteRange({ from: (first ?? 0) + 10, to: (last ?? 0) + 5 });
    await settle();
    ada.commands.undo();
    await settle();
    caretAt(bob, "first", 11);
    await writeTwo(bob, settle);
    ada.commands.redo();
    await settle();
    expect(linesOf(bob)).toEqual(["first word一丁words", ""]);
    ada.commands.undo();
    await settle();
    expect(linesOf(bob)).toEqual(["first words一丁", "last words", ""]);
    const { $head } = bob.tiptap.state.selection;
    expect($head.parent.textBetween(0, $head.parentOffset)).toBe("first words一丁");
  });
});
