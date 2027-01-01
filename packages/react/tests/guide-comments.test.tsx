import {
  build,
  type Comment,
  type CommentStore,
  createMemoryCommentStore,
  createStore,
  type JSONObject,
  type SatrainEditor,
  type Thread,
} from "@satrain/core";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it } from "vitest";
import { CommentsPanel, Editor } from "../src/index.ts";

const says = (words: string): JSONObject => build.doc(build.p(build.text(words)));
const words = says("some words here");
const me = { id: "ada", name: "Ada" };
const mod = /Mac/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true };

beforeAll(async () => {
  await import("../src/comments/late.ts");
  await import("../src/i18n/more.ts");
  // jsdom lays nothing out: what is in the page counts as seen.
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
    configurable: true,
    get: () => 100,
  });
  Object.defineProperty(HTMLElement.prototype, "offsetParent", {
    configurable: true,
    get: () => document.body,
  });
});

const flush = (): Promise<void> => act(() => new Promise<void>((done) => setTimeout(done, 80)));
const page = (): string => document.body.textContent ?? "";

async function open(props: Partial<React.ComponentProps<typeof Editor>>): Promise<SatrainEditor> {
  let editor: SatrainEditor | undefined;
  render(<Editor preset="blocks" content={words} {...props} onReady={(e) => (editor = e)} />);
  await flush();
  if (!editor) throw new Error("no editor");
  return editor;
}
const press = async (editor: SatrainEditor, from: number, to = from): Promise<void> => {
  await act(async () => {
    editor.focus();
    editor.selection.set(from, to);
    fireEvent.keyDown(editor.tiptap.view.dom, { key: "m", code: "KeyM", altKey: true, ...mod });
  });
  await flush();
};
/** The composer that is open, if any. */
const composer = ():
  | (HTMLElement & { editor?: { commands: { insertContent(s: string): void } } })
  | null => document.body.querySelector(".satrain-composer [contenteditable]");
const write = async (text: string): Promise<void> => {
  const box = composer();
  if (!box?.editor) throw new Error("no composer");
  await act(async () => box.editor?.commands.insertContent(text));
  await act(async () => {
    fireEvent.keyDown(box, { key: "Enter", ...mod });
  });
  await flush();
};
const tab = (name: RegExp): HTMLElement => screen.getByRole("tab", { name });
const marked = (editor: SatrainEditor): boolean =>
  JSON.stringify(editor.getJSON()).includes("threadId");

describe("docs/guide/comments.md · add comments", () => {
  it("the sample: Mod+Alt+M writes a thread that the panel shows with the name", async () => {
    const comments = createMemoryCommentStore({ user: me });
    const editor = await open({
      user: me,
      comments,
      children: <CommentsPanel users={(id) => (id === me.id ? me : undefined)} />,
    });
    await press(editor, 6, 11);
    await write("Why this word?");
    expect(marked(editor)).toBe(true);
    const panel = screen.getByRole("complementary", { name: "Comments" });
    expect(panel.textContent).toContain("Why this word?");
    expect(panel.textContent).toContain("Ada");
  });

  it("the three lists: open, resolved, and those whose text was deleted", async () => {
    const comments = createMemoryCommentStore({ user: me });
    const editor = await open({ comments, children: <CommentsPanel /> });
    await act(async () => {
      await editor.comments.create(says("stays open"), { range: { from: 1, to: 5 } });
      await editor.comments.create(says("gets done"), { range: { from: 6, to: 11 } });
      await editor.comments.create(says("loses words"), { range: { from: 12, to: 16 } });
    });
    const [, done] = comments.threads.getSnapshot();
    await act(async () => {
      await comments.resolve(done?.id ?? "", true);
      editor.selection.set(12, 16);
      editor.tiptap.view.dispatch(editor.tiptap.state.tr.deleteSelection());
      await new Promise((ok) => setTimeout(ok, 400));
    });
    const shown = (): string => screen.getByRole("tabpanel").textContent ?? "";
    expect(shown()).toContain("stays open");
    expect(shown()).not.toContain("loses words");
    fireEvent.click(tab(/Resolved/));
    expect(shown()).toContain("gets done");
    fireEvent.click(tab(/removed|deleted/i));
    expect(shown()).toContain("loses words");
    expect(comments.threads.getSnapshot()).toHaveLength(3);
  });

  it("without a panel the chord on commented words opens the thread beside them", async () => {
    const comments = createMemoryCommentStore({ user: me });
    const editor = await open({ comments });
    await press(editor, 6, 11);
    await write("Why this word?");
    expect(page()).not.toContain("Why this word?");
    await press(editor, 8);
    expect(page()).toContain("Why this word?");
    expect(document.body.querySelector(".satrain-comments-button")).not.toBeNull();
  });

  it("a link to a comment: comments.open shows the thread, request asks for a block", async () => {
    const comments = createMemoryCommentStore({ user: me });
    const editor = await open({ comments });
    await act(async () => {
      await editor.comments.create(says("From the link"), { range: { from: 6, to: 11 } });
    });
    const seen: unknown[] = [];
    editor.on("commentClick", (event) => seen.push(event));
    await act(async () => {
      editor.comments.open(comments.threads.getSnapshot()[0]?.id ?? "");
    });
    await flush();
    expect(seen).toHaveLength(1);
    expect(page()).toContain("From the link");
    expect(editor.comments.orphans()).toEqual([]);
    await act(async () => {
      editor.comments.request({ blockId: editor.blocks.list()[0]?.id ?? "" });
    });
    await flush();
    expect(composer()).not.toBeNull();
  });

  it("@ in a comment offers those who commented, without a mentions option", async () => {
    const sara = { id: "sara", name: "Sara" };
    const comments = createMemoryCommentStore({
      user: me,
      threads: [
        {
          id: "t1",
          anchor: { kind: "page" },
          resolved: false,
          createdAt: 1,
          comments: [{ id: "c1", authorId: "sara", author: sara, body: says("hi"), createdAt: 1 }],
        },
      ],
    });
    const editor = await open({ comments, user: me });
    await press(editor, 6, 11);
    await act(async () => composer()?.editor?.commands.insertContent("@"));
    await act(() => new Promise<void>((ok) => setTimeout(ok, 400)));
    const offered = screen.queryAllByRole("option").map((o) => o.textContent);
    expect(offered.join(" ")).toContain("Sara");
  });
});

describe("docs/guide/comments.md · your own store", () => {
  function server(role: "reader" | "writer") {
    const calls: string[] = [];
    let list: readonly Thread[] = [];
    let listener: (threads: readonly Thread[]) => void = () => undefined;
    let down = false;
    let n = 0;
    const comment = (body: JSONObject): Comment => ({
      id: `c${++n}`,
      authorId: "bo",
      body,
      createdAt: 1,
    });
    const http = {
      async post<T>(path: string, input?: unknown): Promise<T> {
        calls.push(`post ${path}`);
        if (down) throw new Error("offline");
        const given = input as { anchor?: Thread["anchor"]; body: JSONObject };
        if (given.anchor) {
          const thread: Thread = {
            id: `t${++n}`,
            anchor: given.anchor,
            comments: [comment(given.body)],
            resolved: false,
            createdAt: 1,
          };
          list = [...list, thread];
          listener(list);
          return thread as T; // as-ok: the fake server answers what was asked
        }
        return comment(given.body) as T; // as-ok: the same
      },
    };
    const commentsOf = (docId: string): CommentStore => {
      const threads = createStore<readonly Thread[]>([]);
      const path = `/api/docs/${docId}/threads`;
      listener = (next) => threads.set(next);
      return {
        threads,
        create: (input) => http.post<Thread>(path, input),
        reply: (threadId, body) => http.post<Comment>(`${path}/${threadId}`, { body }),
        edit: async (threadId, id) => void calls.push(`patch ${path}/${threadId}/${id}`),
        delete: async (threadId) => void calls.push(`del ${path}/${threadId}`),
        resolve: async (threadId) => void calls.push(`patch ${path}/${threadId}`),
        can: (action) => role === "writer" || action === "create" || action === "reply",
      };
    };
    return {
      comments: commentsOf("d1"),
      calls,
      down: (now: boolean) => {
        down = now;
      },
    };
  }

  it("a store that fails leaves nothing in the text and keeps what was written", async () => {
    const at = server("writer");
    const editor = await open({ comments: at.comments });
    at.down(true);
    await press(editor, 6, 11);
    await write("Lost line?");
    expect(marked(editor)).toBe(false);
    expect(composer()?.textContent).toContain("Lost line?");
    at.down(false);
    await act(async () => {
      fireEvent.keyDown(composer() ?? document.body, { key: "Enter", ...mod });
    });
    await flush();
    expect(marked(editor)).toBe(true);
  });

  it("can hides the buttons: a reader writes and answers, and no more", async () => {
    const at = server("reader");
    const editor = await open({ comments: at.comments, children: <CommentsPanel /> });
    await press(editor, 6, 11);
    await write("A question");
    const panel = screen.getByRole("complementary", { name: "Comments" });
    expect(panel.textContent).toContain("A question");
    expect(screen.queryByRole("button", { name: "Resolve" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
  });
});

describe("docs/guide/comments.md · comment without editing", () => {
  it("EC-CMT-06 reserves no toolbar space before the code loads without a comment store", () => {
    const page = (comments?: CommentStore) =>
      renderToStaticMarkup(
        <Editor preset="blocks" mode="commentOnly" toolbar {...(comments ? { comments } : {})} />,
      );
    expect(page(createMemoryCommentStore({ user: me }))).toContain("satrain-toolbar");
    expect(page()).not.toContain("satrain-toolbar");
  });

  it.each([false, true])(
    "offers only Comment on selected words (mobile %s)",
    async (mobileToolbar) => {
      const comments = createMemoryCommentStore({ user: me });
      const editor = await open({ comments, mode: "commentOnly", mobileToolbar, toolbar: true });
      const dom = editor.tiptap.view.dom;
      expect(dom.getAttribute("contenteditable")).toBe("false");
      expect(dom.getAttribute("aria-readonly")).toBe("true");
      expect(dom.tabIndex).toBe(0);
      await act(async () => {
        dom.focus();
        const text = dom.querySelector("p")?.firstChild;
        if (!text) throw new Error("missing text");
        document.getSelection()?.setBaseAndExtent(text, 5, text, 10);
        document.dispatchEvent(new Event("selectionchange"));
      });
      await flush();
      expect(editor.selection.get().text).toBe("words");
      for (const bar of [".satrain-toolbar", ".satrain-bubble"]) {
        const buttons = document.body.querySelectorAll(`${bar} button:not([hidden])`);
        expect(buttons).toHaveLength(1);
        expect(buttons[0]?.getAttribute("aria-label")).toBe("Comment");
        expect(buttons[0]?.getAttribute("aria-disabled")).not.toBe("true");
      }
      const button = document.body.querySelector(
        mobileToolbar ? ".satrain-bubble button" : ".satrain-toolbar button",
      );
      if (!button) throw new Error("missing comment button");
      fireEvent.click(button);
      await flush();
      await write("About those words");
      expect(marked(editor)).toBe(true);
      expect(editor.getText()).toBe("some words here");
    },
  );

  it("keeps text and marks closed to input, shortcuts and commands with undo history", async () => {
    const editor = await open({ comments: createMemoryCommentStore({ user: me }) });
    await act(async () => {
      editor.commands.insertText("x");
      expect(editor.can().undo()).toBe(true);
      editor.setMode("commentOnly");
      editor.focus();
      editor.selection.set(6, 11);
    });
    const before = editor.getJSON();
    const { view } = editor.tiptap;
    await act(async () => {
      for (const key of ["x", "Backspace", "Delete", "Enter"]) fireEvent.keyDown(view.dom, { key });
      for (const key of ["b", "x", "v", "z"]) fireEvent.keyDown(view.dom, { key, ...mod });
      for (const inputType of [
        "insertText",
        "insertFromPaste",
        "insertFromDrop",
        "deleteByCut",
        "formatBold",
        "historyUndo",
      ]) {
        fireEvent(
          view.dom,
          new InputEvent("beforeinput", {
            inputType,
            data: "bad",
            bubbles: true,
            cancelable: true,
          }),
        );
        fireEvent.input(view.dom, { inputType, data: "bad" });
      }
      const data = { getData: () => "bad", files: [], types: ["text/plain"] };
      fireEvent.paste(view.dom, { clipboardData: data });
      fireEvent.drop(view.dom, { dataTransfer: data });
      fireEvent.cut(view.dom);
      expect(editor.commands.toggleBold()).toBe(false);
      expect(editor.commands.insertText("bad")).toBe(false);
      expect(editor.commands.undo()).toBe(false);
      view.dispatch(view.state.tr.insertText("bad"));
      view.dispatch(view.state.tr.deleteSelection());
      expect(editor.chain().toggleBold().run()).toBe(false);
    });
    await flush();
    expect(editor.getJSON()).toEqual(before);
    expect(composer()).toBeNull();
  });

  it("respects a remapped comment shortcut", async () => {
    const editor = await open({
      mode: "commentOnly",
      comments: createMemoryCommentStore({ user: me }),
      shortcuts: { "comment.requestComment": "Mod-Shift-m" },
    });
    await press(editor, 6, 11);
    expect(composer()).toBeNull();
    fireEvent.keyDown(editor.tiptap.view.dom, { key: "M", code: "KeyM", shiftKey: true, ...mod });
    await flush();
    expect(composer()).not.toBeNull();
  });

  it("Mod+Alt+M comments on selected words in commentOnly, and the text stays", async () => {
    const comments = createMemoryCommentStore({ user: me });
    const editor = await open({ comments, mode: "commentOnly" });
    await press(editor, 6, 11);
    expect(composer(), "the composer opens").not.toBeNull();
    await write("Read only here");
    expect(marked(editor)).toBe(true);
    expect(editor.getText()).toBe("some words here");
  });
});
