// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { type BlockId, build, type SatrainEditor } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

/** One deletes the line while the other, who has not heard of it, writes these letters at its end. */
async function meet(letters: string): Promise<string> {
  const page = build.doc(build.p(build.text("one")), build.p(build.text("two")));
  const { editors, down, settle } = await room(page);
  const [a, b] = editors as [SatrainEditor, SatrainEditor];
  down.add(0).add(1);
  a.blocks.remove(a.tiptap.state.doc.child(1).attrs["id"] as BlockId); // as-ok: every block has one
  b.selection.set(b.tiptap.state.doc.content.size - 1);
  for (const letter of letters) b.commands.insertText(letter);
  down.delete(0);
  await pass(60);
  down.clear();
  await settle();
  expect(String(b.tiptap.state.doc)).toBe(String(a.tiptap.state.doc));
  return a.getText();
}

describe("docs/guide/collaboration.md · steps", () => {
  it("a deleted block comes back with twelve new letters, and goes with eleven", async () => {
    expect(await meet("abcdefghijkl")).toContain("abcdefghijkl");
    expect(await meet("abcdefghijk")).not.toContain("abcdefghijk");
  });
});
