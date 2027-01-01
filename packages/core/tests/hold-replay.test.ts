// @vitest-environment jsdom
// The rules of the keys at the edge of a line are a chunk of their own; this file keeps it cold (see `setup-dom.ts`).
Reflect.set(globalThis, "satrainColdChunks", true);

import { caretIn, outline, press } from "@satrain/testing";
import { afterEach, describe, expect, it } from "vitest";
import { createMemoryAuthority } from "../src/engine.ts";
import { edgeKeys } from "../src/features/behaviors/edge-keys.ts";
import { build, createContentEngine, createEditor, openOtSync } from "../src/index.ts";
import { MERGED } from "../src/internal/transactions.ts";

const { doc, p, text } = build;
const engine = createContentEngine({ preset: "blocks" });
const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  document.body.replaceChildren();
});

describe("EC-SYN-100 · a key waits for its rules while others write", () => {
  it("the page follows what comes in, and the key counts where it was pressed", async () => {
    expect(edgeKeys.peek()).toBeNull();
    const page = engine.load(doc(p(text("one")), p(text("two")), p(text("three")))).json;
    const authority = createMemoryAuthority(engine.compiled.schema, page);
    const join = async (clientId: string) => {
      const sync = await openOtSync({ transport: authority, clientId });
      const e = createEditor({ preset: "blocks", sync });
      const el = document.createElement("div");
      document.body.append(el);
      e.mount(el);
      cleanups.push(() => e.destroy());
      return e;
    };
    const [ada, bob] = [await join("ada"), await join("bob")];
    const before = ada.tiptap.state;
    caretIn(ada, "three", "before");
    expect(press(ada, "Backspace")).toBe(true);
    caretIn(bob, "one", "before");
    // A repair shows every rule of the page once more what happened since a change from outside.
    const again = before.tr.insert(0, before.doc.content).setMeta(MERGED, true);
    for (const { spec } of ada.tiptap.state.plugins)
      spec.appendTransaction?.call(undefined as never, [again], before, ada.tiptap.state);
    bob.tiptap.view.dispatch(bob.tiptap.state.tr.insertText("0", 1));
    await new Promise((done) => setTimeout(done, 50));
    expect(outline(ada)).toBe(outline(bob));
    await edgeKeys.load();
    await new Promise((done) => setTimeout(done, 50));
    expect(outline(ada)).toBe('doc[p"0one" p"twothree"]');
    expect(outline(bob)).toBe(outline(ada));
  });
});
