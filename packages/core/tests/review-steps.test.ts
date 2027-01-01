// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { type BlockId, build, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

const line = (words: string): JSONObject => (words ? build.p(build.text(words)) : build.p());
const toggle = (title: string, inside: string): JSONObject =>
  build.node(
    "toggle",
    {},
    build.node("toggleSummary", {}, build.text(title)),
    build.node("toggleContent", {}, line(inside)),
  );
const cell = (words: string): JSONObject => build.node("tableCell", {}, line(words));
/** Blocks with a line in them that says "inside". */
const HOLDERS: Readonly<Record<string, JSONObject>> = {
  list: build.node("bulletList", {}, build.node("listItem", {}, line("inside"))),
  "task list": build.node("taskList", {}, build.node("taskItem", {}, line("inside"))),
  callout: build.node("callout", {}, line("inside")),
  quote: build.node("blockquote", {}, line("inside")),
  table: build.node("table", {}, build.node("tableRow", {}, cell("inside"), cell("x"))),
  "row of columns": build.node(
    "columns",
    {},
    build.node("column", {}, line("inside")),
    build.node("column", {}, line("x")),
  ),
};

/** The caret behind these words. */
function behind(e: SatrainEditor, words: string): void {
  let at = -1;
  e.tiptap.state.doc.descendants((node, pos) => {
    const i = node.isTextblock ? node.textContent.indexOf(words) : -1;
    if (i >= 0 && at < 0) at = pos + 1 + i + words.length;
  });
  expect(at, `"${words}" is on the page`).toBeGreaterThan(0);
  e.selection.set(at);
}
const type = (e: SatrainEditor, words: string): void => {
  for (const letter of words) e.commands.insertText(letter);
};
const enter = (e: SatrainEditor): void => void e.tiptap.commands.keyboardShortcut("Enter");
const last = (e: SatrainEditor): BlockId => e.tiptap.state.doc.lastChild?.attrs["id"] as BlockId; // as-ok: every block has one
const linesOf = (e: SatrainEditor): string[] => {
  const out: string[] = [];
  e.tiptap.state.doc.descendants((node) => {
    if (node.isTextblock) out.push(node.textContent);
  });
  return out;
};

type Work = (e: SatrainEditor) => void;
type First = "ada" | "bob";
/** Both change the page before they see it of each other; `first` reaches the server first. */
async function unseen(
  page: readonly JSONObject[],
  ada: Work,
  bob: Work,
  first: First,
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

const NEW = "a whole new paragraph that Bob has just written";

describe("review: lines that somebody writes in a block somebody else deletes (steps)", () => {
  for (const first of ["ada", "bob"] as const) {
    for (const [name, block] of Object.entries(HOLDERS))
      it(`new lines in a ${name} that goes, ${first} first`, async () => {
        const a = await unseen(
          [line("one"), block, line("end")],
          (e) => {
            const { doc, tr } = e.tiptap.state;
            const from = doc.child(0).nodeSize;
            e.tiptap.view.dispatch(tr.delete(from, from + doc.child(1).nodeSize));
          },
          (e) => {
            behind(e, "inside");
            enter(e);
            type(e, NEW);
          },
          first,
        );
        expect(a.getText()).toContain(NEW);
      });
    it(`control: the same words in the line that was there, ${first} first`, async () => {
      const a = await unseen(
        [line("one"), toggle("title", "inside")],
        (e) => void e.blocks.remove(last(e)),
        (e) => {
          behind(e, "inside");
          type(e, NEW);
        },
        first,
      );
      expect(a.getText()).toContain(NEW);
    });
    it(`one word in an empty line that goes, when that word is on the page already, ${first} first`, async () => {
      const a = await unseen(
        [line("yes we can"), line("")],
        (e) => void e.blocks.remove(last(e)),
        (e) => {
          e.selection.set(e.tiptap.state.doc.content.size - 1);
          type(e, "yes");
        },
        first,
      );
      expect(linesOf(a)).toEqual(["yes we can", "yes"]);
    });
  }
});

describe("review: a line becomes code while somebody writes in it (steps)", () => {
  const bold = build.p(build.text("strong", { type: "bold" }));
  for (const first of ["ada", "bob"] as const)
    it(`bold words stay, ${first} first`, async () => {
      const a = await unseen(
        [line("one"), bold],
        (e) => {
          behind(e, "strong");
          e.commands.setCodeBlock();
        },
        (e) => {
          behind(e, "strong");
          type(e, " words of Bob");
        },
        first,
      );
      expect(a.getText()).toContain("strong words of Bob");
    });
});

describe("review: words that look like ones that came along elsewhere (steps)", () => {
  for (const first of ["ada", "bob"] as const)
    it(`an Enter in one line does not cost a letter in another, ${first} first`, async () => {
      const a = await unseen(
        [line("one two"), line("three"), line("end")],
        (e) => {
          behind(e, "one");
          enter(e);
          const id = e.blocks.list().find((b) => b.text === "three")?.id;
          if (id) e.blocks.move(id, { startOf: "doc" });
        },
        (e) => {
          behind(e, "two");
          type(e, " and more");
          behind(e, "three");
          type(e, " more");
        },
        first,
      );
      expect(linesOf(a).sort()).toEqual([" two and more", "end", "one", "three more"].sort());
    });
});
