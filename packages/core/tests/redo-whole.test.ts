// @vitest-environment jsdom
import { outline, press } from "@satrain/testing";
import { expect, it } from "vitest";
import { build, createEditor } from "../src/index.ts";

it("EC-UND-12 everything selected and typed over, then undone and redone: each step comes back as it was", () => {
  const editor = createEditor({
    preset: "blocks",
    content: build.doc(build.callout("info", build.p(build.text("alpha")))),
  });
  editor.mount(document.body.appendChild(document.createElement("div")));
  editor.focus("start");
  press(editor, "a", { mod: true });
  const seen: string[] = [];
  for (const key of ["Enter", "Backspace", "Delete", "Enter"]) {
    press(editor, key);
    seen.push(outline(editor));
  }
  while (editor.can().undo()) editor.commands.undo();
  expect(outline(editor)).toBe('doc[callout[p"alpha"]]');
  while (editor.can().redo()) {
    editor.commands.redo();
    expect(seen).toContain(outline(editor));
  }
  expect(outline(editor)).toBe(seen.at(-1));
  editor.destroy();
});
