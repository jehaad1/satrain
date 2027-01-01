// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryAuthority } from "../src/engine.ts";
import {
  build,
  createContentEngine,
  createEditor,
  type OtTransport,
  openOtSync,
  type SatrainEditor,
  SatrainError,
} from "../src/index.ts";
import { Plugin } from "../src/kernel/index.ts";

/**
 * EC-SYN-04 stops the sync for good when a stored change cannot be read. These accidents are something else: every
 * stored change here is fine, and the page has to go on by itself once the accident is over.
 */
const engine = createContentEngine({ preset: "blocks" });
const open: SatrainEditor[] = [];
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
  vi.useRealTimers();
});
const p = (words: string) => build.p(build.text(words));

/** Two people on one document; `wrap` is what the first of them reaches the server through. */
async function pair(wrap: (t: OtTransport) => OtTransport = (t) => t) {
  const authority = createMemoryAuthority(
    engine.compiled.schema,
    engine.load(build.doc(p("hello"), p("end"))).json,
  );
  const join = async (clientId: string, transport: OtTransport): Promise<SatrainEditor> => {
    const sync = await openOtSync({ transport, clientId, retryMs: { min: 5, max: 20 } });
    const editor = createEditor({ preset: "blocks", sync });
    const el = document.createElement("div");
    document.body.append(el);
    editor.mount(el);
    open.push(editor);
    return editor;
  };
  const ada = await join("ada", wrap(authority));
  const bob = await join("bob", authority);
  await vi.advanceTimersByTimeAsync(50);
  return { ada, bob };
}

const type = (e: SatrainEditor, words: string): void => {
  e.selection.set(1);
  try {
    e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(words));
  } catch {
    // The accident can come while this person writes, too.
  }
};

/** Both write around the accident; at the end both have everything, and Ada can still write. */
async function bothGoOn(ada: SatrainEditor, bob: SatrainEditor): Promise<void> {
  type(bob, "BOB ");
  await vi.advanceTimersByTimeAsync(500);
  type(ada, "ADA ");
  await vi.advanceTimersByTimeAsync(3000);
  type(bob, "MORE ");
  await vi.advanceTimersByTimeAsync(3000);
  expect(ada.mode).toBe("edit");
  expect(ada.sync?.status.getSnapshot()).toBe("synced");
  for (const words of ["BOB", "ADA", "MORE"]) expect(ada.getText()).toContain(words);
  expect(bob.getJSON()).toEqual(ada.getJSON());
}

/** Throws at the `nth` call and never again. */
const failsAt = (nth: number): (() => void) => {
  let calls = 0;
  return () => {
    calls += 1;
    if (calls === nth) throw new Error("an accident of the page");
  };
};

describe("EC-SYN-04 · an accident that has nothing to do with what is stored", () => {
  it.each(["transaction", "update"] as const)(
    "a listener of the host for `%s` throws once: the page goes on",
    async (event) => {
      const { ada, bob } = await pair();
      ada.tiptap.on(event, failsAt(1));
      await bothGoOn(ada, bob);
    },
  );

  it("a plugin of the host throws once while it draws: the page goes on", async () => {
    const { ada, bob } = await pair();
    const draw = failsAt(1);
    ada.tiptap.registerPlugin(
      new Plugin({
        view: () => ({
          update: (view, before) => {
            if (!before.doc.eq(view.state.doc)) draw();
          },
        }),
      }),
    );
    await bothGoOn(ada, bob);
  });

  it("decorations of the host throw once: the page goes on", async () => {
    const { ada, bob } = await pair();
    const draw = failsAt(1);
    ada.tiptap.registerPlugin(
      new Plugin({
        props: {
          decorations: ({ doc }) => {
            if (doc.textContent.includes("BOB")) draw();
            return null;
          },
        },
      }),
    );
    await bothGoOn(ada, bob);
  });

  it("the listener throws while words of this page are unsent: nothing is lost and both agree", async () => {
    let held = true;
    const { ada, bob } = await pair((t) => ({
      ...t,
      submit: async (...args) => {
        if (held) throw new Error("no connection");
        return t.submit(...args);
      },
      pull: async (version) => {
        if (held) throw new Error("no connection");
        return t.pull(version);
      },
    }));
    held = false;
    await vi.advanceTimersByTimeAsync(500);
    held = true;
    type(ada, "MINE ");
    const [first, last] = bob.blocks.list();
    if (first && last) bob.blocks.move(first.id, { after: last.id });
    type(bob, "THEIRS ");
    ada.tiptap.on("transaction", failsAt(1));
    await vi.advanceTimersByTimeAsync(100);
    held = false;
    await bothGoOn(ada, bob);
    expect(ada.getText()).toContain("MINE");
    expect(ada.getText()).toContain("THEIRS");
  });

  it("the server refuses once with a code of ours: it is asked again", async () => {
    let first = true;
    const { ada, bob } = await pair((t) => ({
      ...t,
      submit: async (...args) => {
        if (!first) return t.submit(...args);
        first = false;
        throw new SatrainError("E_SCHEMA", "The server is being updated.");
      },
    }));
    await bothGoOn(ada, bob);
  });

  it.each([
    ["without steps", {}],
    ["with nothing in it", undefined],
  ])("one answer of the server %s is asked for again", async (_, answer) => {
    let first = true;
    const { ada, bob } = await pair((t) => ({
      ...t,
      pull: async (version) => {
        const got = await t.pull(version);
        if (!first || got.steps.length === 0) return got;
        first = false;
        return answer as unknown as typeof got; // as-ok: a broken answer
      },
    }));
    await bothGoOn(ada, bob);
  });
});
