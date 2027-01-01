// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { type BlockId, build, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

const line = (words: string): JSONObject => build.p(build.text(words));
const cell = (words: string): JSONObject => build.node("tableCell", {}, line(words));

/** Selects these words, or (`behind`) puts the caret behind them. */
function find(e: SatrainEditor, words: string, behind = true): void {
  let at = -1;
  e.tiptap.state.doc.descendants((node, pos) => {
    const i = node.isTextblock ? node.textContent.indexOf(words) : -1;
    if (i >= 0 && at < 0) at = pos + 1 + i;
  });
  expect(at, `"${words}" is on the page`).toBeGreaterThan(0);
  if (behind) e.selection.set(at + words.length);
  else e.selection.set(at, at + words.length);
}
const type = (e: SatrainEditor, words: string): void => {
  for (const letter of words) e.commands.insertText(letter);
};
const idOf = (e: SatrainEditor, words: string): BlockId => {
  const block = e.blocks.list().find(({ text }) => text === words);
  if (!block) throw new Error(`no block says "${words}"`);
  return block.id;
};
const linesOf = (e: SatrainEditor): string[] => {
  const out: string[] = [];
  e.tiptap.state.doc.descendants((node) => {
    if (node.isTextblock) out.push(node.textContent);
  });
  return out;
};

type Work = (e: SatrainEditor) => void;
/** Both change the page before they see it of each other; `first` reaches the server first. */
async function unseen(
  page: readonly JSONObject[],
  ada: Work,
  bob: Work,
  first: "ada" | "bob",
): Promise<SatrainEditor> {
  const { editors, down, settle } = await room(build.doc(...page));
  const [a, b] = editors as [SatrainEditor, SatrainEditor]; // as-ok: two were asked for
  down.add(0).add(1);
  ada(a);
  bob(b);
  down.delete(first === "ada" ? 0 : 1);
  await pass(60);
  down.clear();
  await settle();
  await pass(4000);
  await settle();
  expect(JSON.stringify(b.getJSON())).toBe(JSON.stringify(a.getJSON()));
  a.tiptap.state.doc.check();
  return a;
}

/** She breaks the line and takes its end to the top: the copy there knows nothing of what he did in it. */
const breaksAndMoves: Work = (e) => {
  find(e, "one");
  e.tiptap.commands.splitBlock();
  e.blocks.move(idOf(e, " two three"), { startOf: "doc" });
};

describe("review: tests that turn red when a part of 9594d45 is taken out (steps)", () => {
  for (const first of ["ada", "bob"] as const) {
    it(`a line that two people take somewhere else is there once, also as the only one of a list, ${first} first`, async () => {
      const a = await unseen(
        [line("one"), line("last words"), line("end")],
        (e) => void e.blocks.move(idOf(e, "last words"), { startOf: "doc" }),
        (e) => {
          const { doc, schema, tr } = e.tiptap.state;
          const from = doc.child(0).nodeSize;
          const own = doc.child(1);
          const [list, item] = [schema.nodes["bulletList"], schema.nodes["listItem"]];
          if (!list || !item) throw new Error("no lists");
          tr.delete(from, from + own.nodeSize);
          tr.insert(tr.doc.content.size, list.create(null, item.create(null, own)));
          e.tiptap.view.dispatch(tr);
        },
        first,
      );
      expect(linesOf(a).filter((words) => words === "last words")).toHaveLength(1);
      expect(linesOf(a)).toHaveLength(3);
    });

    it(`a sentence written in the first row of a table that goes stands on the page, ${first} first`, async () => {
      const table = build.node(
        "table",
        {},
        build.node("tableRow", {}, cell("a"), cell("b")),
        build.node("tableRow", {}, cell("c"), cell("d")),
      );
      const a = await unseen(
        [line("one"), table, line("end")],
        (e) => {
          const { doc, tr } = e.tiptap.state;
          const from = doc.child(0).nodeSize + 1;
          e.tiptap.view.dispatch(tr.delete(from, from + doc.child(1).child(0).nodeSize));
        },
        (e) => {
          find(e, "a");
          type(e, " whole sentence of Bob");
        },
        first,
      );
      expect(a.getText().split("a whole sentence of Bob")).toHaveLength(2);
    });

    it(`letters in the end of a line that somebody breaks off and moves are there once, ${first} first`, async () => {
      const a = await unseen(
        [line("one two three"), line("end")],
        breaksAndMoves,
        (e) => {
          find(e, "tw");
          type(e, "XY");
        },
        first,
      );
      expect(a.getText().split("XY")).toHaveLength(2);
    });

    it(`a format there does not write the words a second time, ${first} first`, async () => {
      const a = await unseen(
        [line("one two three"), line("end")],
        breaksAndMoves,
        (e) => {
          find(e, "two", false);
          e.commands.toggleBold();
        },
        first,
      );
      expect(a.getText().split("two")).toHaveLength(2);
    });
  }
});
