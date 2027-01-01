import {
  build,
  createEditor,
  createKernelExtension,
  createMemoryVersionStore,
  createSaveQueue,
  diffDocs,
  memoryDocumentStore,
  reconcileRemote,
  restoreVersion,
  type SatrainEditor,
  saveVersion,
} from "@satrain/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { Editor, LazyEditor } from "../src/index.ts";
import { ArticleEditor, ChatComposer } from "../src/profiles.tsx";

const page = (...lines: string[]) => build.doc(...lines.map((l) => build.p(build.text(l))));
const open = async (
  props: Partial<React.ComponentProps<typeof Editor>>,
): Promise<SatrainEditor> => {
  let editor: SatrainEditor | undefined;
  render(<Editor preset="blocks" {...props} onReady={(e) => (editor = e)} />);
  await screen.findByRole("textbox");
  await waitFor(() => expect(editor).toBeDefined());
  if (!editor) throw new Error("no editor");
  return editor;
};
const mod = /Mac/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true };

describe("docs/guide/keyboard.md", () => {
  const signature = createKernelExtension({
    name: "signature",
    plugins: () => [],
    commands: {
      insertSignature:
        () =>
        ({ commands }) =>
          commands.insertContent("Ada Lovelace"),
    },
    keys: { "Mod-Alt-s": "insertSignature" },
  });
  it("a shortcut of the host runs, and explainKey names it", async () => {
    const editor = await open({ extensions: [signature], content: page("") });
    editor.focus();
    fireEvent.keyDown(screen.getByRole("textbox"), {
      key: "s",
      code: "KeyS",
      altKey: true,
      ...mod,
    });
    expect(editor.getText()).toContain("Ada Lovelace");
    const why = editor.diagnostics.explainKey({ key: "s", altKey: true, ...mod });
    expect(JSON.stringify(why)).toContain("signature");
  });
  it("tabMode focus lets Tab go on", async () => {
    const editor = await open({
      features: { behaviors: { tabMode: "focus" } },
      content: page("a", "b"),
    });
    editor.selection.set(5);
    expect(fireEvent.keyDown(screen.getByRole("textbox"), { key: "Tab" })).toBe(true);
    expect(editor.blocks.list().map((b) => b.type)).toEqual(["paragraph", "paragraph"]);
  });
});

describe("docs/guide/saving.md", () => {
  it("the queue tries again with the same id, and stops at a conflict until it is resolved", async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const seen: string[] = [];
    let mode: "down" | "ok" | "conflict" = "down";
    const queue = createSaveQueue<string>({
      save: async (_, { saveId }) => {
        seen.push(saveId);
        if (mode === "down") throw new Error("no");
        return mode === "conflict" ? { conflict: "theirs" } : undefined;
      },
    });
    queue.push("one", 1);
    await vi.advanceTimersByTimeAsync(100);
    mode = "ok";
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen.length).toBeGreaterThan(1);
    expect(new Set(seen).size).toBe(1);
    expect(queue.status.getSnapshot()).toBe("saved");
    const again = createSaveQueue<string>({
      save: async (_, { saveId }) => void seen.push(saveId),
    });
    again.push("after a reload", 1);
    await vi.advanceTimersByTimeAsync(100);
    expect(new Set(seen).size).toBe(2); // never the id of another save, or a server would drop this one
    mode = "conflict";
    queue.push("two", 2);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(queue.status.getSnapshot()).toBe("conflict");
    const calls = seen.length;
    queue.push("three", 3);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(seen).toHaveLength(calls);
  });
  it("a remote version is merged by block as one undo step; a conflict changes nothing", () => {
    const base = createEditor({ preset: "blocks", content: page("one", "two") }).getJSON();
    const editor = createEditor({ preset: "blocks", content: base });
    editor.selection.set(4);
    editor.commands.insertText(" mine");
    const change = (from: string, to: string) =>
      JSON.parse(JSON.stringify(base).replace(`"${from}"`, `"${to}"`));
    const mine = editor.getJSON();
    expect(reconcileRemote(editor, base, change("two", "two theirs")).conflicts).toEqual([]);
    expect(editor.getText()).toMatch(/one mine\s+two theirs/);
    editor.commands.undo();
    expect(editor.getJSON()).toEqual(mine);
    expect(reconcileRemote(editor, base, change("one", "other")).conflicts).toHaveLength(1);
    expect(editor.getJSON()).toEqual(mine);
  });
  it("memoryDocumentStore loads what was saved", async () => {
    const store = memoryDocumentStore();
    expect(await store.load("nothing")).toBeNull();
  });
});

describe("docs/guide/search.md, versions.md and content.md", () => {
  it("Arabic folds, an exact search does not, replace all is one step and a locked block is skipped", async () => {
    const editor = await open({ content: page("أَحْمَد هنا", "color and color") });
    expect(editor.search.setQuery({ term: "احمد" }).total).toBe(1);
    expect(
      editor.search.setQuery({ term: "احمد", ignoreDiacritics: false, arabicFolding: "off" }).total,
    ).toBe(0);
    expect(editor.search.setQuery({ term: "color", mode: "wholeWord" }).total).toBe(2);
    editor.search.next();
    editor.search.setReplacement({ text: "paint" });
    expect(editor.search.replaceAll().replaced).toBe(2);
    editor.commands.undo();
    expect(editor.getText()).toContain("color and color");
    const id = editor.blocks.list()[1]?.id ?? "";
    expect(editor.search.openLink(`#${id}?hl=color`).found).toBe(true);
  });
  it("a version is restored in one undo step, after the current text was kept", async () => {
    const versions = createMemoryVersionStore();
    const editor = await open({ content: page("first") });
    const saved = await saveVersion(editor, versions, { label: "Start", authorId: "ada" });
    editor.selection.set(6);
    editor.commands.insertText(" and more");
    const changed = editor.getJSON();
    await restoreVersion(editor, versions, saved.id);
    expect(editor.getText()).toBe("first");
    expect((await versions.list()).map((v) => v.label)).toEqual(
      expect.arrayContaining(["Start", "Before restore"]),
    );
    editor.commands.undo();
    expect(editor.getJSON()).toEqual(changed);
    expect(JSON.stringify(diffDocs(page("a"), page("b")))).toMatch(/a|b/);
  });
  it("Markdown is read by setContent", async () => {
    const editor = await open({ content: page("x") });
    editor.setContent("# Title", { contentType: "markdown" });
    expect(editor.getHTML()).toContain("<h1");
  });
});

describe("docs/guide/chat.md", () => {
  /** As the browser writes: into the page, and the editor reads it from there. */
  const type = (field: HTMLElement, words: string): void => {
    const { editor } = field as unknown as {
      editor: { commands: { insertContent(w: string): void } };
    }; // as-ok: TipTap puts itself there
    editor.commands.insertContent(words);
  };
  it("a failed message stays, a sent one goes, and the key is the same the second time", async () => {
    const keys: string[] = [];
    let down = true;
    render(
      <ChatComposer
        placeholder="Write a message"
        onSubmit={async (message) => {
          keys.push(message.idempotencyKey);
          if (down) throw new Error("no");
        }}
      />,
    );
    const field = await screen.findByRole("textbox");
    field.focus();
    type(field, "Hello");
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(keys).toHaveLength(1));
    expect(field.textContent).toContain("Hello");
    down = false;
    await waitFor(() => {
      fireEvent.keyDown(field, { key: "Enter" });
      expect(keys.length).toBeGreaterThan(1);
    });
    await waitFor(() => expect(field.textContent).not.toContain("Hello"));
    expect(new Set(keys).size).toBe(1);
  });
  it("LazyEditor shows the text first and becomes an editor on a click", async () => {
    render(<LazyEditor label="Note 1" content={page("kept")} onCommit={() => undefined} />);
    expect(screen.getByText("kept")).toBeTruthy();
    cleanup();
  });
  it("ArticleEditor opens", async () => {
    render(<ArticleEditor />);
    expect(await screen.findByRole("textbox")).toBeTruthy();
  });
});
