// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build, createEditor } from "../src/index.ts";
import { follow, linesAt } from "../src/sync/follow.ts";
import { createLetterIds } from "../src/sync/letter-ids.ts";
import { wordsBack } from "../src/sync/words-back.ts";

it("review 52cee35: an undo writes bold letters of others back where the line is code by now, and does not stop", () => {
  const editor = createEditor({
    preset: "blocks",
    content: build.doc(
      build.p(build.text("ab"), build.text("X", { type: "bold" }), build.text("c")),
    ),
  });
  const { state } = editor.tiptap;
  const before = state.doc;
  const ids = createLetterIds();
  const [own] = linesAt(before, [{ from: 1, to: 1 }]);
  if (!own) throw new Error("no line");
  const [, b, , c] = ids.of(own.node);
  if (b === undefined || c === undefined) throw new Error("no numbers");
  // My step wrote "b" and "c"; the bold X between them is somebody else's. The undo takes all three.
  const undone = state.tr.delete(2, 5);
  const change = follow(ids, undone, [], true);
  expect(change.took).toHaveLength(1);
  // Before the X is written back, something else makes the line code: no formats in it any more.
  const code = state.schema.nodes["codeBlock"];
  if (!code) throw new Error("no code block");
  const tr = state.apply(undone).tr.setBlockType(1, 1, code);
  expect(tr.doc.firstChild?.type).toBe(code);
  const none = new Set<never>();
  wordsBack(
    {
      before,
      undone,
      since: (pos) => pos,
      ids,
      step: {
        wrote: new Set([b, c]),
        took: none,
        lines: [],
        made: none,
        removed: none,
        marked: none,
        away: none,
      },
    },
    tr,
  );
  expect(String(tr.doc)).toBe('doc(codeBlock("aX"))');
  tr.doc.check();
  editor.destroy();
});
