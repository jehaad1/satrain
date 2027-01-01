// @vitest-environment jsdom
import { build, type JSONObject, memoryKeyValue } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { yjsCommentStore } from "../src/index.ts";
import { sleep } from "./helpers.ts";
import { world } from "./rooms.ts";

const { doc, p, text } = build;
const says = (words: string): JSONObject => doc(p(text(words)));
const words = (body: JSONObject): string =>
  JSON.stringify(body).match(/"text":"([^"]*)"/)?.[1] ?? "";
const page = { kind: "page" } as const;

/** Two people with a document each; `meet` is the moment both are online. */
function pair() {
  let now = 0;
  const clock = () => ++now;
  const [one, two] = [new Y.Doc(), new Y.Doc()];
  const ada = yjsCommentStore({
    doc: one,
    user: { id: "ada", name: "Ada", color: "#0174e0" },
    clock,
  });
  const bob = yjsCommentStore({ doc: two, user: { id: "bob", name: "Bob" }, clock });
  const meet = (): void => {
    Y.applyUpdate(two, Y.encodeStateAsUpdate(one, Y.encodeStateVector(two)));
    Y.applyUpdate(one, Y.encodeStateAsUpdate(two, Y.encodeStateVector(one)));
  };
  const seen = (store: typeof ada) =>
    store.threads.getSnapshot().map((t) => t.comments.map((c) => words(c.body)));
  return { one, two, ada, bob, meet, seen };
}

describe("EC-CMT-13 · comments of a shared document", () => {
  it("what one person writes, edits and resolves the other one reads, with name and color", async () => {
    const { ada, bob, meet, seen } = pair();
    const { id } = await ada.create({ anchor: page, body: says("Why?") });
    meet();
    expect(seen(bob)).toEqual([["Why?"]]);
    const first = bob.threads.getSnapshot()[0]?.comments[0];
    expect(first?.author).toEqual({ id: "ada", name: "Ada", color: "#0174e0" });
    await bob.reply(id, says("Because"));
    await ada.edit(id, first?.id ?? "", says("Why not?"));
    await ada.react?.(id, first?.id ?? "", "👍", true);
    await bob.react?.(id, first?.id ?? "", "👍", true);
    meet();
    expect(seen(ada)).toEqual([["Why not?", "Because"]]);
    expect(ada.threads.getSnapshot()).toEqual(bob.threads.getSnapshot());
    expect(ada.threads.getSnapshot()[0]?.comments[0]?.reactions).toEqual({ "👍": ["ada", "bob"] });
    await bob.resolve(id, true);
    meet();
    expect(ada.threads.getSnapshot()[0]).toMatchObject({ resolved: true, resolvedBy: "bob" });
    await ada.resolve(id, false);
    meet();
    expect(bob.threads.getSnapshot()[0]?.resolved).toBe(false);
  });

  it("two answers at the same moment both stay, in one order for everybody", async () => {
    const { ada, bob, meet, seen } = pair();
    const { id } = await ada.create({ anchor: page, body: says("Why?") });
    meet();
    await Promise.all([ada.reply(id, says("from ada")), bob.reply(id, says("from bob"))]);
    meet();
    expect(seen(ada)[0]).toHaveLength(3);
    expect(seen(ada)).toEqual(seen(bob));
  });

  it("an answer written while the thread is deleted is not lost", async () => {
    const { ada, bob, meet, seen } = pair();
    const { id } = await ada.create({ anchor: page, body: says("Why?") });
    meet();
    await ada.delete(id);
    expect(seen(ada)).toEqual([]);
    await bob.reply(id, says("Because"));
    meet();
    expect(seen(ada)).toEqual([["Because"]]);
    expect(seen(bob)).toEqual([["Because"]]);
  });

  it("only the author edits and deletes a comment", async () => {
    const { ada, bob, meet } = pair();
    await ada.create({ anchor: page, body: says("Why?") });
    meet();
    const thread = bob.threads.getSnapshot()[0];
    const comment = thread?.comments[0];
    expect(["edit", "delete"].map((x) => bob.can(x as "edit", thread, comment))).toEqual([
      false,
      false,
    ]); // as-ok: both are actions
    expect(["reply", "resolve"].map((x) => bob.can(x as "reply", thread, comment))).toEqual([
      true,
      true,
    ]); // as-ok: both are actions
    expect(ada.can("edit", ada.threads.getSnapshot()[0], comment)).toBe(true);
  });

  it("a thread that did not change stays the same object", async () => {
    const { ada } = pair();
    await ada.create({ anchor: page, body: says("one") });
    const { id } = await ada.create({ anchor: page, body: says("two") });
    const [before] = ada.threads.getSnapshot();
    await ada.reply(id, says("three"));
    expect(ada.threads.getSnapshot()[0]).toBe(before);
  });

  it("what another program wrote there does no harm", async () => {
    const { one, ada, seen } = pair();
    const all = one.getMap("satrain-comments");
    all.set("a", 5);
    all.set("b", new Y.Map([["anchor", { kind: "text" }]]));
    const bad = new Y.Map<unknown>();
    all.set("c", bad);
    bad.set("anchor", page);
    bad.set("createdAt", 1);
    bad.set(
      "comments",
      Y.Array.from(["x", new Y.Map([["id", "1"]]), new Y.Map([["reaction:{", 1]])]),
    );
    one.getMap("satrain-comment-people").set("ada", { name: { evil: true } });
    expect(seen(ada)).toEqual([]);
    await ada.create({ anchor: page, body: says("fine") });
    expect(seen(ada)).toEqual([["fine"]]);
    await expect(ada.reply("nowhere", says("x"))).rejects.toThrow("Unknown thread");
  });
});

describe("EC-CMT-14 · comments in a room", () => {
  let w: ReturnType<typeof world>;
  afterEach(() => w?.end());
  const until = (check: () => void): Promise<void> => vi.waitFor(check, { timeout: 6000 });

  it("they need no option, reach the others with their words marked, and are there after a reload", async () => {
    w = world({});
    const content = doc(p(text("first words")));
    const store = memoryKeyValue();
    const a = w.join("ada", { content, store, user: { id: "ada", name: "Ada" } });
    const b = w.join("bob", { user: { id: "bob", name: "Bob" } });
    await until(() => expect(b.editor.getText()).toBe("first words"));
    a.editor.selection.set(1, 6);
    await a.editor.comments.create(says("Why first?"));
    await until(() => {
      const [thread] = b.editor.comments.store?.threads.getSnapshot() ?? [];
      expect(b.editor.comments.rangeOf(thread?.id ?? "")).toEqual({ from: 1, to: 6 });
    });
    const [thread] = b.editor.comments.store?.threads.getSnapshot() ?? [];
    expect(thread?.anchor).toMatchObject({ kind: "text", quote: "first" });
    expect(thread?.comments[0]?.author?.color).toMatch(/^#/);
    await b.editor.comments.store?.reply(thread?.id ?? "", says("Because"));
    await sleep(400);
    const again = w.join("ada", { content, store, user: { id: "ada", name: "Ada" } });
    await until(() =>
      expect(again.editor.comments.store?.threads.getSnapshot()[0]?.comments).toHaveLength(2),
    );
  }, 30_000);

  it("can be left out", () => {
    w = world({});
    expect(w.join("ada", { comments: false }).editor.comments.store).toBeNull();
  });
});
