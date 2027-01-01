// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

async function offline(...lines: string[]) {
  const { editors, down } = await room(
    build.doc(...lines.map((words) => build.p(build.text(words)))),
  );
  const [a, b] = editors;
  if (!a || !b) throw new Error("Missing writer");
  down.add(0).add(1);
  const join = async (first = 0) => {
    down.delete(first);
    await pass(150);
    down.clear();
    await pass(150);
    for (const e of editors) expect(e.sync?.pending.getSnapshot()).toBe(0);
    expect(a.getJSON()).toEqual(b.getJSON());
    return a.getText().split("\n\n");
  };
  return { a, b, join };
}

for (const edit of ["deletion", "split", "replacement"]) {
  it(`EC-SRT-09 a stale copy of a new paragraph cannot reverse a ${edit} after sorting`, async () => {
    const { a, b, join } = await offline("delta", "charlie", "bravo", "alpha");
    const [delta, charlie, bravo, alpha] = a.blocks.list();
    if (!delta || !charlie || !bravo || !alpha) throw new Error("Missing lines");
    const moveFirst = edit === "replacement";
    const moved = moveFirst
      ? a.blocks.move(delta.id, { after: charlie.id })
      : a.blocks.move(alpha.id, { before: bravo.id });
    expect(moved).toBe(true);
    b.blocks.insert([{ type: "paragraph", text: "new draft" }], {
      before: moveFirst ? charlie.id : alpha.id,
    });
    b.blocks.sort("doc");
    const line = b.blocks.list().find((block) => block.text === "new draft");
    if (!line) throw new Error("Missing new line");
    const at = line.pos + 1;
    if (edit === "replacement") {
      b.selection.set(at + 4, at + 9);
      b.commands.insertText("final");
    } else if (edit === "deletion") {
      b.selection.set(at + 3, at + 9);
      b.tiptap.commands.deleteSelection();
    } else {
      b.selection.set(at + 3);
      b.tiptap.commands.splitBlock();
    }
    const expected = [
      "alpha",
      "bravo",
      "charlie",
      "delta",
      moveFirst ? "new final" : "new",
      ...(edit === "split" ? [" draft"] : []),
    ];
    expect(b.getText().split("\n\n")).toEqual(expected);
    expect((await join()).sort()).toEqual(expected.sort());
  });
}

for (const edit of ["insertion", "deletion"]) {
  it(`EC-SYN-79 two splits and a sort keep the other writer's ${edit} in the first part`, async () => {
    const { a, b, join } = await offline("task A B", "end");
    if (edit === "insertion") {
      a.selection.set(5);
      a.commands.insertText("s");
    } else {
      a.selection.set(1, 2);
      a.tiptap.commands.deleteSelection();
    }
    b.selection.set(8);
    b.tiptap.commands.splitBlock();
    b.selection.set(6);
    b.tiptap.commands.splitBlock();
    b.blocks.sort("doc");
    expect(b.getText().split("\n\n")).toEqual(["A ", "B", "end", "task "]);
    expect(await join(edit === "insertion" ? 0 : 1)).toEqual([
      "A ",
      "B",
      "end",
      edit === "insertion" ? "tasks " : "ask ",
    ]);
  });
}

it("EC-SYN-44 sorting must not put unselected paragraphs inside the range I replace", async () => {
  const { editors } = await room(
    build.doc(...["Alpha", "Zulu", "Bravo", "Charlie"].map((words) => build.p(build.text(words)))),
  );
  const [a, b] = editors;
  if (!a || !b) throw new Error("Missing writer");
  b.selection.set(1, 12);
  const selected = () => {
    const { doc, selection } = b.tiptap.state;
    return doc.textBetween(selection.from, selection.to, "|");
  };
  expect(selected()).toBe("Alpha|Zulu");
  a.blocks.sort("doc");
  await pass(150);
  expect(b.getText()).toBe("Alpha\n\nBravo\n\nCharlie\n\nZulu");
  expect.soft(selected()).not.toMatch(/Bravo|Charlie/);
  b.commands.insertText("X");
  await pass(150);
  for (const e of editors) expect(e.sync?.pending.getSnapshot()).toBe(0);
  expect(a.getJSON()).toEqual(b.getJSON());
  expect(a.getText()).toContain("Bravo\n\nCharlie");
});

it("EC-SYN-44 removing two adjectives cannot extend the selected phrase to the other animal", async () => {
  const original = "the red fox and the blue dog";
  const { editors } = await room(build.doc(build.p(build.text(original))));
  const [a, b] = editors;
  if (!a || !b) throw new Error("Missing writer");
  const selected = () => {
    const { doc, selection } = b.tiptap.state;
    return doc.textBetween(selection.from, selection.to);
  };
  b.selection.set(1 + original.indexOf("blue"), 1 + original.length);
  expect(selected()).toBe("blue dog");
  a.selection.set(1, 1 + original.length);
  a.commands.insertText("the fox and the dog");
  await pass(150);
  expect(b.getText()).toBe("the fox and the dog");
  expect.soft(selected()).not.toMatch(/fox|and/);
  b.commands.insertText("cat");
  await pass(150);
  for (const e of editors) expect(e.sync?.pending.getSnapshot()).toBe(0);
  expect(a.getJSON()).toEqual(b.getJSON());
  expect(a.getText()).toContain("the fox and the ");
});
