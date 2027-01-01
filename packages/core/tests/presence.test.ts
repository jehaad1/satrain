// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  asBlockId,
  type BlockId,
  build,
  createContentEngine,
  createEditor,
  createStore,
  type PresenceAdapter,
  type PresenceUser,
  resolveStablePoint,
  type SatrainEditor,
  type StableRange,
  type SyncAdapter,
  stableSelection,
} from "../src/index.ts";
import { presenceColors } from "../src/presence/ink.ts";
import { createPresenceTracker } from "../src/presence/tracker.ts";

const T = build.text;
const engine = createContentEngine({ preset: "blocks" });
const seed = engine.load(build.doc(build.p(T("hello world")), build.p(T("second paragraph")))).json;
const open: SatrainEditor[] = [];
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});

function fake(): {
  sync: SyncAdapter;
  users: ReturnType<typeof createStore<readonly PresenceUser[]>>;
  sent: unknown[];
} {
  const users = createStore<readonly PresenceUser[]>([]);
  const sent: unknown[] = [];
  const presence: PresenceAdapter = {
    users,
    setLocal: (s) => void sent.push(s),
  };
  const sync: SyncAdapter = {
    kind: "custom",
    capabilities: {
      remoteCarets: "approximate",
      offline: false,
      serverTransforms: false,
      undo: "pm",
    },
    extensions: () => [],
    status: createStore("synced"),
    pending: createStore(0),
    presence,
    flush: () => Promise.resolve(),
    destroy: () => undefined,
  };
  return { sync, users, sent };
}
function make(sync: SyncAdapter): SatrainEditor {
  const e = createEditor({ preset: "blocks", content: seed, sync });
  const el = document.createElement("div");
  document.body.append(el);
  e.mount(el);
  open.push(e);
  return e;
}
const blockId = (e: SatrainEditor, i: number): BlockId => {
  const id = asBlockId(String(e.tiptap.state.doc.child(i).attrs["id"]));
  if (!id) throw new Error("a block without an id");
  return id;
};
const range = (id: string, a: number, b: number): StableRange => ({
  start: { blockId: id, offset: a },
  end: { blockId: id, offset: b },
});
const user = (
  id: string,
  selection: StableRange | null,
  extra: Partial<PresenceUser> = {},
): PresenceUser => ({
  id,
  name: id.toUpperCase(),
  color: "#1971c2",
  selection,
  ...extra,
});

/** The layer beside the text, once it is drawn (it is a chunk of its own and draws once per frame). */
async function drawn(e: SatrainEditor, count: number): Promise<HTMLElement> {
  const layer = (): HTMLElement | null =>
    e.tiptap.view.dom.parentElement?.querySelector<HTMLElement>(".satrain-presence") ?? null;
  await vi.waitFor(() =>
    expect(
      layer()?.querySelectorAll(".satrain-presence-caret:not([data-gone])") ?? [],
    ).toHaveLength(count),
  );
  return layer() as HTMLElement;
}
const caretOf = (layer: HTMLElement, id: string): HTMLElement =>
  layer.querySelector(`.satrain-presence-caret[data-user='${id}']`) as HTMLElement;

describe("presence layer", () => {
  it("EC-SYN-PRES-02 draws everyone beside the text, never in it", async () => {
    const { sync, users } = fake();
    const e = make(sync);
    users.set([user("ada", range(blockId(e, 0), 0, 5)), user("bob", range(blockId(e, 1), 3, 3))]);
    const layer = await drawn(e, 2);
    expect(e.tiptap.view.dom.querySelector("[class*=presence], [data-presence]")).toBeNull();
    expect(layer.getAttribute("aria-hidden")).toBe("true");
    const ada = caretOf(layer, "ada");
    expect(ada.querySelector(".satrain-presence-label")?.textContent).toBe("ADA");
    expect(ada.style.getPropertyValue("--satrain-presence-color")).toBe("#1971c2");
    users.set([user("bob", range(blockId(e, 1), 3, 3))]);
    await drawn(e, 1);
  });

  it("EC-SYN-55 names at one place stand on each other by their own height, and hang below without room", async () => {
    const { sync, users } = fake();
    const e = make(sync);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(18);
    const rects = [{}] as unknown as DOMRectList; // as-ok: only its length is read
    vi.spyOn(Element.prototype, "getClientRects").mockReturnValue(rects);
    vi.spyOn(e.tiptap.view, "coordsAtPos").mockReturnValue({
      left: 20,
      right: 20,
      top: 60,
      bottom: 105,
    });
    const at = range(blockId(e, 0), 0, 0);
    users.set(["a", "b", "c", "d", "e"].map((id) => user(id, at)));
    const layer = await drawn(e, 5);
    const names = ["a", "b", "c", "d", "e"].map((id) => {
      const caret = caretOf(layer, id);
      return [
        caret.hasAttribute("data-below") ? "below" : "above",
        caret.style.getPropertyValue("--satrain-presence-lift"),
      ].join(" ");
    });
    expect(names).toEqual(["above 0px", "above 19px", "above 38px", "below 0px", "below 19px"]);
    vi.restoreAllMocks();
  });

  it("twenty people who move cost no transaction", async () => {
    const { sync, users } = fake();
    const e = make(sync);
    let transactions = 0;
    e.tiptap.on("transaction", () => transactions++);
    for (let i = 0; i < 20; i++)
      users.set(
        Array.from({ length: 20 }, (_, n) => user(`u${n}`, range(blockId(e, 0), i % 9, i % 9))),
      );
    await drawn(e, 20);
    expect(transactions).toBe(0);
  });

  it("a user whose block is gone, a hostile color and a hostile name are harmless", async () => {
    const { sync, users } = fake();
    const e = make(sync);
    users.set([
      user("ghost", range("nope", 0, 3)),
      user("evil", range(blockId(e, 0), 0, 2), {
        name: '<img src=x onerror="alert(1)">',
        color: "red;background:url(x)",
      }),
    ]);
    const layer = await drawn(e, 1);
    expect(layer.querySelector("img")).toBeNull();
    expect(layer.querySelector(".satrain-presence-label")?.textContent).toContain("<img");
    expect(caretOf(layer, "evil").style.getPropertyValue("--satrain-presence-color")).toBe("");
  });

  it("the typing flag is mirrored, and the name is readable on every color", async () => {
    const { sync, users } = fake();
    const e = make(sync);
    users.set([user("ada", range(blockId(e, 0), 1, 1), { typing: true })]);
    expect(caretOf(await drawn(e, 1), "ada").hasAttribute("data-typing")).toBe(true);
    expect([
      presenceColors("#1971c2")?.ink,
      presenceColors("#687690")?.ink,
      presenceColors("#ffd43b")?.ink,
      presenceColors("#fff")?.ink,
      presenceColors("#000")?.ink,
    ]).toEqual(["#ffffff", "#ffffff", "#000000", "#000000", "#ffffff"]);
  });

  it("EC-SYN-46 between two messages a caret stays with its text, and an old number does not pull it back", () => {
    const { sync } = fake();
    const e = make(sync);
    const tracker = createPresenceTracker();
    const at = (n: number, extra = {}): PresenceUser =>
      user("ada", range(blockId(e, 0), n, n), extra);
    const text = (): string => {
      const { to } = tracker.places.get("ada") ?? { to: 1 };
      return e.tiptap.state.doc.textBetween(1, to);
    };
    const edit = (words: string, pos: number, remote: boolean): void => {
      const tr = e.tiptap.state.tr.insertText(words, pos);
      if (remote) tr.setMeta("satrain:remote", true);
      e.tiptap.view.dispatch(tr);
      tracker.follow(tr);
    };
    tracker.update([at(5)], e.tiptap.state.doc);
    expect(text()).toBe("hello");
    edit("AAA ", 1, false); // I write before it
    expect(text()).toBe("AAA hello");
    tracker.update([at(5, { typing: true })], e.tiptap.state.doc); // the same number, read before my words arrived
    expect(text()).toBe("AAA hello");
    edit("!", 10, true); // they write at it
    expect(text()).toBe("AAA hello!");
    edit("?", 11, false); // I write at it
    expect(text()).toBe("AAA hello!");
    tracker.update([at(3)], e.tiptap.state.doc);
    expect(text()).toBe("AAA");
    tracker.update([], e.tiptap.state.doc);
    expect(tracker.places.size).toBe(0);
  });

  it("EC-SYN-46 a caret goes with the block it is in when I move it, also back again", () => {
    const { sync } = fake();
    const e = make(sync);
    const tracker = createPresenceTracker();
    e.tiptap.on("transaction", ({ transaction, appendedTransactions }) =>
      tracker.follow(transaction, ...appendedTransactions),
    );
    const id = blockId(e, 0);
    tracker.update(
      [user("ada", range(id, 2, 2)), user("bob", range(id, 1, 4))],
      e.tiptap.state.doc,
    );
    const where = (name: string): string => {
      const { from, to } = tracker.places.get(name) ?? { from: 0, to: 0 };
      const $from = e.tiptap.state.doc.resolve(from);
      return `${$from.parent.attrs["id"]} ${$from.parentOffset} ${to - from}`;
    };
    const both = [`${id} 2 0`, `${id} 1 3`];
    expect(["ada", "bob"].map(where)).toEqual(both);
    e.blocks.move(id, { after: blockId(e, 1) });
    expect(e.blocks.list()[0]?.id).not.toBe(id);
    expect(["ada", "bob"].map(where)).toEqual(both);
    e.commands.undo();
    expect(e.blocks.list()[0]?.id).toBe(id);
    expect(["ada", "bob"].map(where)).toEqual(both);
  });

  it("stable points survive edits elsewhere and clamp into their block", () => {
    const { sync } = fake();
    const e = make(sync);
    const id = blockId(e, 1);
    e.selection.set(e.tiptap.state.doc.child(0).nodeSize + 4);
    const sel = stableSelection(e.tiptap.state);
    expect(sel?.start).toEqual({ blockId: id, offset: 3 });
    e.tiptap.view.dispatch(e.tiptap.state.tr.insertText("XX", 1));
    const pos = resolveStablePoint(e.tiptap.state.doc, { blockId: id, offset: 3 });
    expect(e.tiptap.state.doc.textBetween(pos ?? 0, (pos ?? 0) + 3)).toBe("ond");
    const far = resolveStablePoint(e.tiptap.state.doc, { blockId: id, offset: 9999 }) ?? 0;
    expect(e.tiptap.state.doc.textBetween(far - 3, far)).toBe("aph");
    expect(resolveStablePoint(e.tiptap.state.doc, { blockId: "missing", offset: 0 })).toBeNull();
  });

  it("publishes the local selection (throttled), typing, and clears everything on destroy", async () => {
    const { sync, sent } = fake();
    const e = make(sync);
    await import("../src/presence/wire.ts"); // its own chunk
    await Promise.resolve();
    e.focus();
    sent.length = 0;
    e.selection.set(3);
    e.selection.set(4);
    e.selection.set(5);
    await new Promise((r) => setTimeout(r, 160));
    const withSel = sent.filter((s) => (s as { selection: unknown }).selection !== null);
    expect(withSel.length).toBeGreaterThanOrEqual(1);
    expect(withSel.length).toBeLessThanOrEqual(2); // throttled: not one message per call
    const last = withSel.at(-1) as { selection: StableRange; focusedBlock: string };
    expect(last.selection.end.offset).toBe(4); // pos 5 = offset 4 in the first paragraph
    expect(last.focusedBlock).toBe(blockId(e, 0));
    e.destroy();
    expect(sent.at(-1)).toEqual({ selection: null, typing: false, focusedBlock: null });
  });

  it("a press brings the focus first and its place later: the others never see the caret at the top", async () => {
    const { sync, sent } = fake();
    const e = make(sync);
    await import("../src/presence/wire.ts"); // its own chunk
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 120));
    e.tiptap.view.focus();
    await new Promise((r) => setTimeout(r, 60));
    e.selection.set(5);
    await new Promise((r) => setTimeout(r, 160));
    const places = sent.flatMap((s) => {
      const { selection } = s as { selection: StableRange | null };
      return selection ? [selection.end.offset] : [];
    });
    expect(new Set(places)).toEqual(new Set([4]));
    e.destroy();
  });

  it("an edit that came from someone else does not say that this person is typing; their own does", async () => {
    const { sync, sent } = fake();
    const e = make(sync);
    await import("../src/presence/wire.ts"); // its own chunk
    await Promise.resolve();
    e.focus();
    const typing = (): boolean => sent.some((s) => (s as { typing: boolean }).typing);
    e.tiptap.view.dispatch(
      e.tiptap.state.tr.insertText("theirs ", 1).setMeta("satrain:remote", true),
    );
    await new Promise((r) => setTimeout(r, 160));
    expect(e.getText()).toContain("theirs hello");
    expect(typing()).toBe(false);
    e.tiptap.view.dispatch(e.tiptap.state.tr.insertText("mine ", 1));
    await new Promise((r) => setTimeout(r, 160));
    expect(typing()).toBe(true);
  });

  it("typing ends by itself after a pause, with the caret where it was", async () => {
    const { sync, sent } = fake();
    const e = make(sync);
    await import("../src/presence/wire.ts"); // its own chunk
    await Promise.resolve();
    e.focus();
    e.tiptap.view.dispatch(e.tiptap.state.tr.insertText("mine ", 1));
    const last = (): unknown => (sent.at(-1) as { typing: boolean } | undefined)?.typing;
    await expect.poll(last).toBe(true);
    await expect.poll(last, { timeout: 4000 }).toBe(false);
  });
});
