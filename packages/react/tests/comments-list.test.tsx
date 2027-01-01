import {
  build,
  createMemoryCommentStore,
  type JSONObject,
  type SatrainEditor,
} from "@satrain/core";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { CommentsPanel, Editor } from "../src/index.ts";

const says = (words: string): JSONObject => build.doc(build.p(build.text(words)));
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
afterEach(cleanup);

const flush = (): Promise<void> => act(() => new Promise<void>((done) => setTimeout(done, 60)));
const button = (): HTMLElement | null => document.body.querySelector(".satrain-comments-button");
const list = (): HTMLElement | null => document.body.querySelector(".satrain-comments-pop");

async function setup(panel = false) {
  const comments = createMemoryCommentStore({ user: { id: "ada", name: "Ada" } });
  let editor: SatrainEditor | undefined;
  render(
    <Editor
      comments={comments}
      content={build.doc(build.p(build.text("some words here")))}
      onReady={(e) => {
        editor = e;
      }}
      {...(panel ? { slots: { footer: (e: SatrainEditor) => <CommentsPanel editor={e} /> } } : {})}
    />,
  );
  await flush();
  if (!editor) throw new Error("no editor");
  const e = editor;
  const say = (words: string, from: number, to: number): Promise<void> =>
    act(async () => {
      await e.comments.create(says(words), { range: { from, to } });
      await new Promise((done) => setTimeout(done, 60));
    });
  return { editor: e, comments, say };
}

describe("EC-CMT-18 · all comments, without a panel", () => {
  it("a button counts the open threads and opens the list of all", async () => {
    const { comments, say } = await setup();
    expect(button()).toBeNull();
    await say("Why these?", 6, 11);
    await say("And these?", 1, 5);
    expect(button()?.textContent).toBe("Comments2");

    fireEvent.click(button() as HTMLElement);
    await flush();
    expect(list()?.textContent).toContain("Why these?");
    expect(list()?.textContent).toContain("And these?");

    // A resolved one is counted no longer, and is in its own list.
    const [first] = comments.threads.getSnapshot();
    await act(() => comments.resolve(first?.id ?? "", true));
    expect(button()?.textContent).toBe("Comments1");
    expect(list()?.textContent).not.toContain("Why these?");
    fireEvent.click(list()?.querySelector('[data-tab="resolved"]') as HTMLElement);
    expect(list()?.textContent).toContain("Why these?");
  });

  it("its words are lit while a thread is chosen, and not after the list has closed", async () => {
    const { say } = await setup();
    await say("Why these?", 6, 11);
    fireEvent.click(button() as HTMLElement);
    await flush();
    fireEvent.click(list()?.querySelector(".satrain-thread__anchor") as HTMLElement);
    const words = document.body.querySelector(".satrain-comment");
    expect(words?.hasAttribute("data-active")).toBe(true);
    fireEvent.click(button() as HTMLElement);
    await flush();
    expect(list()).toBeNull();
    expect(words?.hasAttribute("data-active")).toBe(false);
  });

  it("with a panel in sight there is no button", async () => {
    const { say } = await setup(true);
    await say("Why these?", 6, 11);
    expect(button()).toBeNull();
  });
});

it("EC-SEC-22 a comment with a moment that no calendar has is shown like the others", async () => {
  const written = {
    id: "c1",
    authorId: "bob",
    body: says("still readable"),
    createdAt: 1e300,
  };
  const comments = createMemoryCommentStore({
    user: { id: "ada", name: "Ada" },
    threads: [
      {
        id: "t1",
        anchor: { kind: "page" },
        comments: [written],
        resolved: false,
        createdAt: 1e300,
      },
    ],
  });
  render(
    <Editor
      comments={comments}
      slots={{ footer: (e: SatrainEditor) => <CommentsPanel editor={e} /> }}
    />,
  );
  await flush();
  expect(document.body.textContent).toContain("still readable");
});
