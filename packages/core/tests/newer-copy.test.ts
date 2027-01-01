// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build, type SatrainEditor } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

/** Write at the end of the line that ends with `words`. */
function write(e: SatrainEditor, words: string, more: string): void {
  e.tiptap.state.doc.descendants((n, pos) => {
    if (n.isTextblock && n.textContent.endsWith(words)) e.selection.set(pos + 1 + n.content.size);
  });
  e.commands.insertText(more);
}

it("EC-SRT-09 what I wrote last in my new line stays when both sorted or moved the lines around it", async () => {
  const lines = ["delta", "charlie", "bravo", "alpha", ""].map((words) =>
    words ? build.p(build.text(words)) : build.p(),
  );
  const { editors, down } = await room(build.doc(...lines));
  const [a, b] = editors;
  if (!a || !b) throw new Error("Missing writer");
  down.add(0).add(1);
  const [delta, charlie] = a.blocks.list();
  if (!delta || !charlie) throw new Error("Missing block");
  write(a, "", " theirs");
  a.blocks.move(delta.id, { after: charlie.id });
  write(b, "", " mine");
  const { schema, tr } = b.tiptap.state;
  b.tiptap.view.dispatch(tr.insert(7, schema.node("paragraph", {}, schema.text(" new"))));
  b.blocks.sort("doc");
  write(b, "new", " later");
  down.delete(0);
  await pass(150);
  down.delete(1);
  await pass(150);
  expect(a.getJSON()).toEqual(b.getJSON());
  const said = a.getText().split("\n\n");
  expect(said).toHaveLength(6);
  expect(said).toEqual(
    expect.arrayContaining(["alpha", "bravo", "charlie", "delta", " new later"]),
  );
});
