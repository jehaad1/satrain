// @vitest-environment jsdom
import { caretIn } from "@satrain/testing";
import { afterEach, describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";

const open: SatrainEditor[] = [];
function mk(...blocks: JSONObject[]): SatrainEditor {
  const el = document.createElement("div");
  document.body.append(el);
  const e = createEditor({ preset: "blocks", content: build.doc(...blocks) });
  e.mount(el);
  open.push(e);
  return e;
}
const aligns = (e: SatrainEditor): unknown[] =>
  (e.getJSON()["content"] as { attrs?: Record<string, unknown> }[]).map(
    (b) => b.attrs?.["textAlign"] ?? null,
  );
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});

describe("setTextAlign", () => {
  it("aligns every selected block in one step, and undo brings all of them back", () => {
    const e = mk(
      build.p(build.text("one")),
      build.h(2, build.text("two")),
      build.p(build.text("three")),
    );
    e.commands.selectAll();
    expect(e.commands.setTextAlign({ align: "center" })).toBe(true);
    expect(aligns(e)).toEqual(["center", "center", "center"]);
    e.commands.undo();
    expect(aligns(e)).toEqual([null, null, null]);
  });
  it("stores nothing for the reading edge, and leaves the other blocks alone", () => {
    const e = mk(build.p(build.text("one")), build.p(build.text("two")));
    caretIn(e, "one");
    e.commands.setTextAlign({ align: "end" });
    expect(aligns(e)).toEqual(["end", null]);
    e.commands.setTextAlign({ align: "start" });
    expect(aligns(e)).toEqual([null, null]);
  });
});
