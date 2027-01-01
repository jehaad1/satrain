import {
  build,
  createMemoryCommentStore,
  type JSONObject,
  type SatrainEditor,
} from "@satrain/core";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { CommentsPanel, Editor } from "../src/index.ts";

const says = (words: string): JSONObject => build.doc(build.p(build.text(words)));
beforeAll(async () => {
  // Their chunks are on their way in a browser as well; here they are warm.
  await import("../src/comments/late.ts");
  await import("../src/i18n/more.ts");
});
afterEach(cleanup);

const flush = (): Promise<void> => act(() => new Promise<void>((done) => setTimeout(done, 60)));
const card = (): HTMLElement | null => document.body.querySelector(".satrain-threads");

async function setup(panel = false) {
  const comments = createMemoryCommentStore({ user: { id: "ada", name: "Ada" } });
  let editor: SatrainEditor | undefined;
  render(
    <Editor
      comments={comments}
      content={build.doc(build.p(build.text("some words here")), build.p(build.text("others")))}
      onReady={(e) => {
        editor = e;
      }}
      {...(panel ? { slots: { footer: (e: SatrainEditor) => <CommentsPanel editor={e} /> } } : {})}
    />,
  );
  await flush();
  if (!editor) throw new Error("no editor");
  const e = editor;
  await act(async () => {
    await e.comments.create(says("Why these?"), { range: { from: 6, to: 11 } });
  });
  const press = async (focus = false): Promise<void> => {
    act(() => e.selection.set(8));
    await act(async () => e.focus());
    if (focus) act(() => e.comments.request());
    else act(() => e.tiptap.view.dispatch(e.tiptap.state.tr.setMeta("satrain:commentClick", 8)));
    await flush();
  };
  return { editor: e, comments, press };
}

describe("EC-CMT-16 · a press on commented words, without a panel", () => {
  it("shows the thread beside them with its author, and the caret stays in the text", async () => {
    const { editor, press } = await setup();
    await press();
    expect(card()?.textContent).toContain("Why these?");
    expect(card()?.textContent).toContain("Ada");
    expect(card()?.contains(document.activeElement)).toBe(false);
    expect(document.body.querySelector(".satrain-comment")?.hasAttribute("data-active")).toBe(true);
    // The caret goes to other words: the thread is closed.
    act(() => editor.selection.set(20));
    await flush();
    expect(card()).toBeNull();
    expect(document.body.querySelector(".satrain-comment")?.hasAttribute("data-active")).toBe(
      false,
    );
  });

  it("asked for with the keyboard, the line for an answer has the focus", async () => {
    const { press } = await setup();
    await press(true);
    expect(card()?.contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.getAttribute("contenteditable")).toBe("true");
  });

  it("goes when the thread is deleted by somebody else, and stays to be reopened when it is resolved", async () => {
    const { comments, press } = await setup();
    await press();
    const id = comments.threads.getSnapshot()[0]?.id ?? "";
    await act(() => comments.resolve(id, true));
    expect(card()?.querySelector('[aria-label="Reopen"]')).not.toBeNull();
    await act(() => comments.delete(id));
    await flush();
    expect(card()).toBeNull();
  });

  it("EC-CMT-34 closes when it is resolved in there, and the caret has the keys again", async () => {
    const { comments, press } = await setup();
    await press();
    const button = card()?.querySelector<HTMLElement>('[aria-label="Resolve"]');
    act(() => button?.focus());
    await act(async () => button?.click());
    await flush();
    expect(comments.threads.getSnapshot()[0]?.resolved).toBe(true);
    expect(card()).toBeNull();
    expect(document.activeElement?.classList.contains("ProseMirror")).toBe(true);
  });
});
