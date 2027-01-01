// @vitest-environment jsdom
// The rules of the keys at the edge of a line are a chunk of their own; this file keeps it cold (see `setup-dom.ts`).
Reflect.set(globalThis, "satrainColdChunks", true);

import { caretIn, outline, press, where } from "@satrain/testing";
import { afterEach, describe, expect, it } from "vitest";
import { edgeKeys } from "../src/features/behaviors/edge-keys.ts";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";

const open: SatrainEditor[] = [];
function mk(blocks: JSONObject[]): SatrainEditor {
  const el = document.createElement("div");
  document.body.append(el);
  const e = createEditor({ preset: "blocks", content: build.doc(...blocks) });
  e.mount(el);
  open.push(e);
  return e;
}
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});
/** Let a resolved chunk's `then` and the dispatch it makes run. */
const settle = async (): Promise<void> => {
  await new Promise((done) => setTimeout(done));
};

describe("EC-BHV-34 · a key at the edge of a line that beats the chunk with its rules", () => {
  it("EC-BHV-34 every press counts, as soon as the rules are here; the middle of a line never waits", async () => {
    expect(edgeKeys.peek()).toBeNull();
    const e = mk([build.p(build.text("one")), build.h(2, build.text("two"))]);
    caretIn(e, "two", "before");
    expect(press(e, "Backspace")).toBe(true); // taken: the browser must not delete on its own
    expect(press(e, "Backspace")).toBe(true);
    expect(outline(e)).toBe('doc[p"one" h2"two"]');
    await edgeKeys.load();
    await settle();
    expect(outline(e)).toBe('doc[p"onetwo"]'); // the heading became a paragraph, then it joined
    expect(where(e)).toBe("one|two");
  });
  it("EC-BHV-34 an editor that is gone by then is left alone", async () => {
    const e = mk([build.p(build.text("one"))]);
    caretIn(e, "one", "before");
    press(e, "Backspace");
    e.destroy();
    await edgeKeys.load();
    await settle();
  });
});
