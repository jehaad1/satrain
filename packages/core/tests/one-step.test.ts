// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { asOneStep, build, createEditor, type SatrainEditor } from "../src/index.ts";

let editor: SatrainEditor | undefined;
afterEach(() => {
  editor?.destroy();
  document.body.replaceChildren();
});
const make = (): SatrainEditor => {
  const e = createEditor({ preset: "blocks", content: build.doc(build.p(build.text("One"))) });
  const el = document.createElement("div");
  document.body.append(el);
  e.mount(el);
  editor = e;
  return e;
};
const types = (e: SatrainEditor): string[] => e.blocks.list({ depth: 0 }).map((b) => b.type);

describe("EC-UND-01 several commands, one action", () => {
  it("one undo takes all of them back, and only them", () => {
    const e = make();
    e.selection.set(4);
    e.commands.insertText(" two");
    const before = e.getJSON();
    asOneStep(e, () => {
      const [id] = e.blocks.insert(
        { type: "paragraph" },
        { after: e.blocks.list()[0]?.id as never },
      );
      const at = id ? e.blocks.get(id) : null;
      e.selection.set((at?.pos ?? 0) + 1);
      e.commands.setHeading({ level: 2 });
      e.commands.toggleBlockquote();
    });
    expect(types(e).length).toBeGreaterThan(1);
    e.commands.undo();
    expect(e.getJSON()).toEqual(before);
    e.commands.undo();
    expect(e.getText()).toBe("One");
  });

  it("a command after it is a step of its own, and an error leaves the editor as it was", () => {
    const e = make();
    asOneStep(e, () => e.commands.setHeading({ level: 1 }));
    e.selection.set(1, 4);
    e.commands.toggleBold();
    e.commands.undo();
    expect(types(e)).toEqual(["heading"]);
    expect(() =>
      asOneStep(e, () => {
        throw new Error("stop");
      }),
    ).toThrow("stop");
    e.commands.setParagraph();
    e.commands.undo();
    expect(types(e)).toEqual(["heading"]);
  });
});
