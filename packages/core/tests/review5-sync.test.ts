// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryAuthority } from "../src/engine.ts";
import {
  build,
  createContentEngine,
  createEditor,
  type JSONObject,
  type OtTransport,
  openOtSync,
  type SatrainEditor,
  SatrainError,
} from "../src/index.ts";
import { room } from "./sync-room.ts";

const engine = createContentEngine({ preset: "blocks" });
const open: SatrainEditor[] = [];
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
  vi.useRealTimers();
});
const p = (words: string) => build.p(build.text(words));
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** The place behind (or before) these words. */
function placeOf(e: SatrainEditor, words: string, before = false): number {
  let found = -1;
  e.tiptap.state.doc.descendants((node, pos) => {
    const i = node.isTextblock ? node.textContent.indexOf(words) : -1;
    if (i >= 0 && found < 0) found = pos + 1 + i + (before ? 0 : words.length);
  });
  expect(found).toBeGreaterThan(0);
  return found;
}
const write = (e: SatrainEditor, words: string, at: number): void =>
  e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(words, at));
function idOf(e: SatrainEditor, words: string) {
  const block = e.blocks.list().find((b) => b.text.includes(words));
  if (!block) throw new Error(`no block says ${words}`);
  return block.id;
}
const erase = (e: SatrainEditor, words: string): void =>
  e.tiptap.view.dispatch(e.tiptap.state.tr.delete(placeOf(e, words, true), placeOf(e, words)));

describe("EC-SYN-81 one gives a line another kind and writes at two places of it", () => {
  const LINE = "alpha beta gamma delta end";
  const kinds = ["codeBlock", "heading"] as const;
  const orders = [
    [0, 1],
    [1, 0],
  ] as const;
  const cases = kinds.flatMap((kind) => orders.map((order) => ({ kind, order })));

  async function both(
    kind: (typeof kinds)[number],
    order: readonly number[],
    other: (e: SatrainEditor) => void,
  ): Promise<string> {
    const { editors, down, settle } = await room(build.doc(p("top"), p(LINE), p("last")));
    const [ada, bob] = editors;
    if (!ada || !bob) throw new Error("two editors");
    down.add(0).add(1);
    ada.blocks.turnInto(idOf(ada, "gamma"), kind);
    write(ada, "FIRST ", placeOf(ada, "alpha", true));
    write(ada, " SECOND", placeOf(ada, "end"));
    other(bob);
    for (const i of order) {
      down.delete(i);
      await settle();
    }
    expect(bob.getJSON()).toEqual(ada.getJSON());
    return ada.getText();
  }
  const times = (page: string, words: string): number => page.split(words).length - 1;

  it.each(cases)("$kind, $order: a word the other took out stays out", async ({ kind, order }) => {
    const page = await both(kind, order, (bob) => erase(bob, " beta"));
    expect(page).toContain("FIRST alpha gamma delta end SECOND");
  });
  it.each(cases)("$kind, $order: no word stands there twice", async ({ kind, order }) => {
    const page = await both(kind, order, (bob) => {
      erase(bob, " beta");
      write(bob, " THIRD", placeOf(bob, "end"));
    });
    for (const words of ["alpha", "gamma", "delta", "end", "FIRST", "SECOND", "THIRD"])
      expect([words, times(page, words)]).toEqual([words, 1]);
  });
  it.each(cases)("$kind, $order: nor after an Enter of the other", async ({ kind, order }) => {
    const page = await both(kind, order, (bob) => {
      bob.selection.set(placeOf(bob, "beta"));
      bob.tiptap.commands.keyboardShortcut("Enter");
    });
    for (const words of ["alpha", "beta", "gamma", "delta", "FIRST"])
      expect([words, times(page, words)]).toEqual([words, 1]);
  });
});

/** Two people on one document; `wrap` is what the first of them reaches the server through. */
async function pair(
  wrap: (t: OtTransport) => OtTransport = (t) => t,
  content: readonly JSONObject[] = [p("hello")],
) {
  const authority = createMemoryAuthority(
    engine.compiled.schema,
    engine.load(build.doc(...content)).json,
  );
  const told: unknown[] = [];
  const join = async (clientId: string, transport: OtTransport): Promise<SatrainEditor> => {
    const sync = await openOtSync({
      transport,
      clientId,
      retryMs: { min: 5, max: 20 },
      onError: (error) => void told.push(error),
    });
    const editor = createEditor({ preset: "blocks", sync });
    const el = document.createElement("div");
    document.body.append(el);
    editor.mount(el);
    open.push(editor);
    return editor;
  };
  const ada = await join("ada", wrap(authority));
  const bob = await join("bob", authority);
  await pass(50);
  return { ada, bob, authority, told };
}

describe("EC-SYN-04 what ends the sync, and what does not", () => {
  it.each([
    ["a refusal of another server", Object.assign(new Error("no"), { status: 403 })],
    ["a refusal of ours", new SatrainError("E_POLICY", "This page is only read.")],
    ["a code of the host", Object.assign(new Error("no"), { code: "forbidden" })],
  ])("a listener of the host throws %s once: the page goes on", async (_, error) => {
    const { ada, bob } = await pair();
    let first = true;
    ada.tiptap.on("transaction", ({ transaction }) => {
      if (!first || !transaction.docChanged) return;
      first = false;
      throw error;
    });
    write(bob, "BOB ", 1);
    await pass(1000);
    expect(ada.mode).toBe("edit");
    write(ada, "ADA ", 1);
    await pass(1000);
    expect(ada.sync?.status.getSnapshot()).toBe("synced");
    expect(bob.getJSON()).toEqual(ada.getJSON());
  });

  it.each([
    ["an empty change", [{}]],
    ["nothing for a change", [null]],
    ["a change for another page", [{ stepType: "replace", from: 900, to: 901 }]],
  ])("one answer has %s: it is asked for again", async (_, steps) => {
    let first = true;
    const { ada, bob } = await pair((t) => ({
      ...t,
      pull: async (version) => {
        const got = await t.pull(version);
        if (!first || got.steps.length === 0) return got;
        first = false;
        return { steps, clientIds: ["bob"] } as unknown as typeof got; // as-ok: a broken answer
      },
    }));
    write(bob, "BOB ", 1);
    await pass(1000);
    expect(ada.mode).toBe("edit");
    expect(bob.getJSON()).toEqual(ada.getJSON());
  });

  it("a stored change no page can show ends it, and is not asked for again and again", async () => {
    let pulls = 0;
    const { ada, authority, told } = await pair((t) => ({
      ...t,
      pull: (version) => {
        pulls += 1;
        return t.pull(version);
      },
    }));
    const { version } = await authority.load();
    const table: JSONObject = { type: "table", content: [p("words")] };
    const step: JSONObject = { stepType: "replace", from: 0, to: 0, slice: { content: [table] } };
    expect(await authority.submit(version, [step], "newer")).toEqual({ accepted: true });
    await pass(3000);
    pulls = 0;
    await pass(3000);
    expect(pulls).toBe(0);
    expect(ada.mode).toBe("readOnly");
    expect(told).toContainEqual(expect.objectContaining({ code: "E_SCHEMA" }));
  });
});

describe("EC-SYN-81 a listener of the host writes while a change arrives", () => {
  /** Ada's words need 40 ms to the server; the listener writes one sign into the last line. */
  async function busy(listens: boolean, content: readonly JSONObject[]) {
    let lag = 0;
    const slow = (): Promise<void> => new Promise((r) => setTimeout(r, lag));
    const { ada, bob, authority } = await pair(
      (t) => ({
        ...t,
        submit: (...args) => slow().then(() => t.submit(...args)),
        pull: (version) => slow().then(() => t.pull(version)),
      }),
      content,
    );
    lag = 40;
    let first = listens;
    ada.tiptap.on("update", () => {
      if (!first) return;
      first = false;
      write(ada, "!", placeOf(ada, "last"));
    });
    write(bob, " one", placeOf(bob, "alpha"));
    await pass(45);
    return { ada, bob, authority };
  }

  it.each([false, true])("(it writes: %s) a long remark is kept", async (listens) => {
    const { ada, bob } = await busy(listens, [p("alpha"), p("beta"), p("last")]);
    write(ada, " and a long remark of Ada", placeOf(ada, "beta"));
    await pass(5);
    bob.blocks.remove(idOf(bob, "beta"));
    await pass(3000);
    expect(ada.getText()).toContain("and a long remark of Ada");
    expect(bob.getJSON()).toEqual(ada.getJSON());
  });

  it.each([false, true])("(it writes: %s) both have the same numbers", async (listens) => {
    const cell = (words: string) => ({ type: "tableCell", content: [p(words)] });
    const table = { type: "table", content: [{ type: "tableRow", content: [cell("a")] }] };
    const { ada, bob, authority } = await busy(listens, [p("alpha"), table, p("last")]);
    let pos = -1;
    bob.tiptap.state.doc.descendants((node, at) => {
      if (node.type.name === "tableCell") pos = at;
    });
    const { version } = await authority.load();
    const step = { stepType: "attr", pos, attr: "colspan", value: 200 };
    expect(await authority.submit(version, [step], "other")).toEqual({ accepted: true });
    await pass(1000);
    expect(ada.getJSON()).toEqual(bob.getJSON());
  });
});
