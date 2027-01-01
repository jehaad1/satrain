// @vitest-environment jsdom
// This file keeps the late chunks cold (see `setup-dom.ts`).
Reflect.set(globalThis, "satrainColdChunks", true);

import { type } from "@satrain/testing";
import { expect, it } from "vitest";
import { build, createEditor } from "../src/index.ts";

it("EC-PST-22 a paste over selected words keeps the words that were written over them meanwhile", async () => {
  const el = document.createElement("div");
  document.body.append(el);
  const e = createEditor({ preset: "blocks", content: build.doc(build.p(build.text("a word"))) });
  e.mount(el);
  e.tiptap.commands.setTextSelection({ from: 3, to: 7 });
  const { done } = e.clipboard.paste({ html: "<b>PASTED</b>" });
  type(e, "abc");
  expect(e.getText()).toBe("a abc");
  await done;
  expect(e.getText()).toBe("a PASTEDabc");
  e.destroy();
});
