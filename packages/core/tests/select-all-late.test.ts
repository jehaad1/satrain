// @vitest-environment jsdom
// Select all must not wait for the late keys; this file keeps their chunk cold (see `setup-dom.ts`).
Reflect.set(globalThis, "satrainColdChunks", true);

import { caretIn, press } from "@satrain/testing";
import { expect, it } from "vitest";
import { edgeKeys } from "../src/features/behaviors/edge-keys.ts";
import { build, createEditor } from "../src/index.ts";

it("EC-BHV-34 select all never waits for the rules of other keys, a copy may follow at once: the line, then all of the page", async () => {
  const el = document.createElement("div");
  document.body.append(el);
  const lines = ["one", "two"].map((t) => build.p(build.text(t)));
  const e = createEditor({ preset: "blocks", content: build.doc(...lines) });
  e.mount(el);
  const chosen = (): string => {
    const { from, to } = e.tiptap.state.selection;
    return e.tiptap.state.doc.textBetween(from, to, "|");
  };
  caretIn(e, "one", "before");
  expect(edgeKeys.peek()).toBeNull();
  expect(press(e, "a", { mod: true })).toBe(true); // not the browser's own, which takes the whole page at once
  expect(press(e, "a", { mod: true })).toBe(true);
  await edgeKeys.load();
  await Promise.resolve();
  expect(chosen()).toBe("one|two");
  caretIn(e, "two", "before");
  press(e, "a", { mod: true });
  expect(chosen()).toBe("two");
  e.destroy();
});
