// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { createMemoryAuthority } from "../src/engine.ts";
import { build, createContentEngine, createEditor, openOtSync } from "../src/index.ts";
import { Plugin } from "../src/kernel/index.ts";
import { room } from "./sync-room.ts";

const p = (s: string) => build.p(build.text(s));

it("EC-SYN-04 a single broken reply after a plugin failure still gets another try", async () => {
  const engine = createContentEngine({ preset: "blocks" });
  const wire = createMemoryAuthority(
    engine.compiled.schema,
    engine.load(build.doc(p("start"))).json,
  );
  let replies = 0;
  const sync = await openOtSync({
    clientId: "ada",
    retryMs: { min: 5, max: 10 },
    transport: {
      ...wire,
      pull: async (v) => {
        const got = await wire.pull(v);
        if (got.steps.length && ++replies === 2) return { ...got, clientIds: [] };
        return got;
      },
    },
  });
  const e = createEditor({ preset: "blocks", sync });
  try {
    e.mount(document.body.appendChild(document.createElement("div")));
    await vi.advanceTimersByTimeAsync(50);
    e.tiptap.registerPlugin(
      new Plugin({
        state: {
          init: () => null,
          apply(tr) {
            if (tr.docChanged && replies === 1) throw new Error("The view is not ready");
            return null;
          },
        },
      }),
    );
    const change = e.tiptap.state.tr.insertText("hi ", 1).steps.map((s) => s.toJSON());
    await wire.submit(0, change, "bob");
    await vi.advanceTimersByTimeAsync(500);
    expect(e.mode).toBe("edit");
    expect(e.getText()).toBe("hi start");
  } finally {
    e.destroy();
  }
});

it("EC-SYN-04 a temporarily filtered remote change is applied only once", async () => {
  const { editors, down, settle } = await room(build.doc(p("alpha beta"), p("last")));
  const [ada, bob] = editors;
  if (!ada || !bob) throw new Error("Need two editors");
  down.add(0);
  ada.tiptap.view.dispatch(ada.tiptap.state.tr.insertText("!", 17));
  bob.tiptap.view.dispatch(bob.tiptap.state.tr.insertText("BRAVO", 7, 11));
  await vi.advanceTimersByTimeAsync(50);
  let refused = false;
  ada.tiptap.registerPlugin(
    new Plugin({
      filterTransaction(tr) {
        if (!refused && tr.getMeta("satrain:remote")) {
          refused = true;
          return false;
        }
        return true;
      },
    }),
  );
  down.clear();
  await settle();
  expect(refused).toBe(true);
  expect(ada.getJSON()).toEqual(bob.getJSON());
  expect(ada.getText()).toContain("last!");
  expect(ada.getText().split("BRAVO")).toHaveLength(2);
});

it.each([
  ["mention", { type: "mention", attrs: { label: "Sara", kind: "user", targetId: "7" } }, "@Sara"],
  ["formula", { type: "mathInline", attrs: { latex: "x^2" } }, "x^2"],
] as const)(
  "EC-SYN-79 a %s keeps its words when the other writer makes code and edits both ends",
  async (_, thing, words) => {
    const line = "the target line";
    const { editors, down, settle } = await room(build.doc(p(line), p("last")));
    const [ada, bob] = editors;
    const block = ada?.blocks.list().find((b) => b.text === line);
    if (!ada || !bob || !block) throw new Error("Need two editors on the same line");
    down.add(0).add(1);
    ada.blocks.turnInto(block.id, "codeBlock");
    ada.tiptap.view.dispatch(ada.tiptap.state.tr.insertText(" SECOND", 1 + line.length));
    ada.tiptap.view.dispatch(ada.tiptap.state.tr.insertText("FIRST ", 1));
    bob.selection.set(1 + "the target".length);
    bob.tiptap.view.dispatch(bob.tiptap.state.tr.insertText(" ask "));
    bob.tiptap.commands.insertContent(thing);
    down.delete(0);
    await settle();
    down.clear();
    await settle();
    expect(ada.getJSON()).toEqual(bob.getJSON());
    expect(ada.getText()).toContain(`FIRST the target ask ${words} line SECOND`);
  },
);
