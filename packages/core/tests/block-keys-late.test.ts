// @vitest-environment jsdom
// The arrows and Enter on selected blocks come with the late keys; this file keeps their chunk cold (see `setup-dom.ts`).
Reflect.set(globalThis, "satrainColdChunks", true);

import { caretIn, outline, press, where } from "@satrain/testing";
import { expect, it } from "vitest";
import { edgeKeys } from "../src/features/behaviors/edge-keys.ts";
import { build, createEditor } from "../src/index.ts";

it("EC-BHV-34 arrows and Enter pressed on selected blocks before their rules are here all count, in order", async () => {
  const el = document.createElement("div");
  document.body.append(el);
  const lines = ["one", "two", "three", "four"].map((t) => build.p(build.text(t)));
  const e = createEditor({ preset: "blocks", content: build.doc(...lines) });
  e.mount(el);
  caretIn(e, "one", "before");
  press(e, "Escape");
  expect(edgeKeys.peek()).toBeNull();
  for (const key of ["ArrowDown", "ArrowDown", "Enter"]) expect(press(e, key)).toBe(true); // the browser gets none
  await edgeKeys.load();
  await new Promise((done) => setTimeout(done)); // one key after the other
  expect(where(e)).toBe("three|");
  expect(outline(e)).toBe('doc[p"one" p"two" p"three" p"four"]');
  e.destroy();
});
