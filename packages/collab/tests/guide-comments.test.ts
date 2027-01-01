// @vitest-environment jsdom
import "fake-indexeddb/auto";
import { build, createEditor, createMemoryCommentStore, type SatrainEditor } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { type RoomSyncOptions, roomSync, yjsCommentStore } from "../src/index.ts";

// Node's channel hands jsdom a Uint8Array of another realm, so the tabs are faked in this one.
const tabs = new Map<string, Set<Tab>>();
class Tab {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  readonly name: string;
  constructor(name: string) {
    this.name = name;
    tabs.set(name, (tabs.get(name) ?? new Set()).add(this));
  }
  postMessage(data: unknown): void {
    for (const to of tabs.get(this.name) ?? [])
      if (to !== this)
        setTimeout(
          () => to.onmessage?.({ data: data instanceof Uint8Array ? data.slice() : data }),
          0,
        );
  }
  close(): void {
    tabs.get(this.name)?.delete(this);
  }
}
vi.stubGlobal("BroadcastChannel", Tab);

const me = { id: "ada", name: "Ada" };
const bo = { id: "bo", name: "Bo" };
const open: SatrainEditor[] = [];
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});

async function join(options: RoomSyncOptions): Promise<SatrainEditor> {
  const sync = roomSync(options);
  const editor = createEditor({ preset: "blocks", sync, user: options.user ?? me });
  editor.mount(document.body.appendChild(document.createElement("div")));
  open.push(editor);
  await vi.waitFor(() => expect(editor.getText()).toContain("launch"));
  return editor;
}
const content = build.doc(build.p(build.text("the launch plan")));
const says = build.doc(build.p(build.text("Why?")));
const count = (e: SatrainEditor): number => e.comments.threads.getSnapshot().length;

describe("docs/guide/comments.md · in a room", () => {
  it("comments are on without any option, reach the others and are there after a reload", async () => {
    const room = "launch-plan";
    const ada = await join({ room, user: me, content });
    const other = await join({ room, user: bo });
    const made = await ada.comments.create(says, { range: { from: 5, to: 11 } });
    expect(made.ok).toBe(true);
    await vi.waitFor(() => expect(count(other)).toBe(1));
    await vi.waitFor(() => expect(other.comments.anchored().size).toBe(1));
    const theirs = other.comments.threads.getSnapshot()[0];
    const store = other.comments.store;
    if (!theirs || !store) throw new Error("no thread");
    expect(store.can("reply", theirs)).toBe(true);
    expect(store.can("resolve", theirs)).toBe(true);
    expect(store.can("edit", theirs, theirs.comments[0])).toBe(false);
    expect(store.can("delete", theirs, theirs.comments[0])).toBe(false);
    await ada.sync?.flush();
    for (const e of open.splice(0)) e.destroy();
    const again = await join({ room, user: me });
    expect(count(again)).toBe(1);
    expect(again.comments.anchored().size).toBe(1);
  });

  it("comments: false gives none, and a store of your own goes before the room's", async () => {
    const none = await join({ room: "quiet", user: me, content, comments: false });
    expect(none.comments.store).toBeNull();
    expect(none.comments.canComment()).toBe(false);
    const own = createMemoryCommentStore({ user: me });
    const sync = roomSync({ room: "own", user: me });
    const editor = createEditor({ preset: "blocks", sync, comments: own });
    open.push(editor);
    expect(editor.comments.store).toBe(own);
  });

  it("yjsCommentStore is the same store for a document of your own", async () => {
    const doc = new Y.Doc();
    const far = new Y.Doc();
    const comments = yjsCommentStore({ doc, user: me });
    const thread = await comments.create({ anchor: { kind: "page" }, body: says });
    Y.applyUpdate(far, Y.encodeStateAsUpdate(doc));
    const theirs = yjsCommentStore({ doc: far, user: bo });
    expect(theirs.threads.getSnapshot().map((t) => t.id)).toEqual([thread.id]);
    expect(theirs.can("edit", thread, thread.comments[0])).toBe(false);
    expect(comments.can("edit", thread, thread.comments[0])).toBe(true);
  });
});
