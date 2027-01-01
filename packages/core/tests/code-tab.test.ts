// @vitest-environment jsdom
import { press } from "@satrain/testing";
import { afterEach, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";

const open: SatrainEditor[] = [];
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});
/** A page that starts with a code block, and the selection between two places of its text. */
function code(text: string, from: number, to = from): SatrainEditor {
  const el = document.createElement("div");
  document.body.append(el);
  const block: JSONObject = { type: "codeBlock", content: [build.text(text)] };
  const e = createEditor({ preset: "blocks", content: build.doc(block, build.p()) });
  open.push(e);
  e.mount(el);
  e.selection.set(from + 1, to + 1);
  return e;
}
const text = (e: SatrainEditor): string => e.tiptap.state.doc.child(0).textContent;
const caret = (e: SatrainEditor): number[] => {
  const { from, to } = e.tiptap.state.selection;
  return [from - 1, to - 1];
};
const out = { shift: true } as const;

it("EC-BHV-38 Shift-Tab in an empty first line of code adds nothing, and undo still reaches the start", () => {
  const e = code("\nlet a = 1;", 0);
  press(e, "Enter");
  e.selection.set(1);
  press(e, "Tab", out);
  expect(text(e)).toBe("\n\nlet a = 1;");
  e.commands.undo();
  expect(text(e)).toBe("\nlet a = 1;");
});

it("EC-BHV-38 Shift-Tab takes one step from the line wherever the caret stands in it", () => {
  for (const at of [0, 1, 2, 4, 9]) {
    const e = code("    let a;\n    b", at);
    press(e, "Tab", out);
    expect(text(e)).toBe("  let a;\n    b");
    expect(caret(e)).toEqual([Math.max(0, at - 2), Math.max(0, at - 2)]);
    press(e, "Tab", out);
    press(e, "Tab", out); // nothing is left to take
    expect(text(e)).toBe("let a;\n    b");
  }
  const tab = code("\tx\n y", 0, 5);
  press(tab, "Tab", out);
  expect(text(tab)).toBe("x\ny");
});

it("EC-BHV-38 selected lines move together in one undo step, a line the selection only reaches stays", () => {
  const e = code("a\n\nb\nc", 0, 5); // to the start of the line with c
  press(e, "Tab");
  expect(text(e)).toBe("  a\n  \n  b\nc");
  press(e, "Tab", out);
  expect(text(e)).toBe("a\n\nb\nc");
  e.commands.undo();
  expect(text(e)).toBe("  a\n  \n  b\nc");
  e.commands.undo();
  expect(text(e)).toBe("a\n\nb\nc");
});
