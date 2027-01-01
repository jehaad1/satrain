// @vitest-environment jsdom
import { seededRandom } from "@satrain/testing";
import { describe, expect, it } from "vitest";
import { type BlockId, build, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { flawOf } from "./structure-ops.ts";
import { pass, room } from "./sync-room.ts";
import { nestedPage } from "./undo-cases.ts";
import { createWitness, withLettersApart } from "./witness.ts";

const line = (words: string): JSONObject => build.p(build.text(words));
const toggle = (title: string, inside: string): JSONObject =>
  build.node(
    "toggle",
    {},
    build.node("toggleSummary", {}, build.text(title)),
    build.node("toggleContent", {}, line(inside)),
  );
const cell = (words: string): JSONObject => build.node("tableCell", {}, line(words));
const table = build.node("table", {}, build.node("tableRow", {}, cell("last words"), cell("x")));
const list = (...words: string[]): JSONObject =>
  build.node("bulletList", {}, ...words.map((one) => build.node("listItem", {}, line(one))));

function caret(e: SatrainEditor, offset: number, words = "last words"): void {
  let at = -1;
  e.tiptap.state.doc.descendants((node, pos) => {
    if (node.isTextblock && node.textContent === words) at = pos + 1 + offset;
  });
  expect(at).toBeGreaterThan(0);
  e.selection.set(at);
}
const lastId = (e: SatrainEditor): BlockId => e.tiptap.state.doc.lastChild?.attrs["id"] as BlockId; // as-ok: every block has one
const remove = (e: SatrainEditor): void => void e.blocks.remove(lastId(e));
const moveUp = (e: SatrainEditor): void => void e.blocks.move(lastId(e), { startOf: "doc" });
const makeToggle = (e: SatrainEditor): void => {
  caret(e, 0);
  e.commands.insertToggle();
};
const backspace = (e: SatrainEditor): void => {
  caret(e, 0);
  e.tiptap.commands.keyboardShortcut("Backspace");
};

interface Case {
  readonly page: readonly JSONObject[];
  /** What she had done before, and he has seen. */
  readonly before?: (e: SatrainEditor) => void;
  readonly change: (e: SatrainEditor) => void;
}

/** She changes the page while he writes in "last words". Neither has seen what the other does. */
async function meet(
  { page, before, change }: Case,
  words: string,
  first: "change" | "typing",
): Promise<string> {
  const { editors, down, settle } = await room(build.doc(line("one"), ...page));
  const [a, b] = editors as [SatrainEditor, SatrainEditor];
  before?.(a);
  await settle();
  down.add(0).add(1);
  const was = a.tiptap.state.doc;
  change(a);
  expect(a.tiptap.state.doc.eq(was)).toBe(false);
  caret(b, 5);
  for (const letter of words) b.commands.insertText(letter);
  down.delete(first === "change" ? 0 : 1);
  await pass(60);
  down.clear();
  await settle();
  expect(JSON.stringify(b.getJSON())).toBe(JSON.stringify(a.getJSON()));
  expect(flawOf(a)).toBeNull();
  return String(a.tiptap.state.doc);
}

const WORDS = "BOB wrote a whole lot here ";
const count = (page: string, words: string): number => page.split(words).length - 1;

const KEPT: Readonly<Record<string, Case>> = {
  "makes a toggle of the line": { page: [line("last words")], change: makeToggle },
  "undoes that toggle": {
    page: [line("last words")],
    before: makeToggle,
    change: (e) => void e.commands.undo(),
  },
  "redoes that toggle": {
    page: [line("last words")],
    before: (e) => {
      makeToggle(e);
      e.commands.undo();
    },
    change: (e) => void e.commands.redo(),
  },
  "moves the toggle it is the title of": { page: [toggle("last words", "in it")], change: moveUp },
  "takes the toggle apart": { page: [toggle("last words", "in it")], change: backspace },
  "joins it with the line above": { page: [line("last words")], change: backspace },
  "joins it with the item above": { page: [list("a"), line("last words")], change: backspace },
};

describe("EC-SYN-77 · somebody changes what a line is while somebody else writes in it (steps)", () => {
  for (const [name, one] of Object.entries(KEPT))
    for (const first of ["change", "typing"] as const)
      it(`she ${name}, ${first} first: his words are there once`, async () => {
        for (const words of ["B", WORDS]) {
          const page = await meet(one, words, first);
          expect(count(page, `last ${words}words`), page).toBe(1);
        }
      });

  it("two people make something else of one line: it is there once", async () => {
    const page = await meet(
      { page: [list("a"), line("last words")], change: moveUp },
      "",
      "change",
    );
    expect(count(page, "last words")).toBe(1);
    const { editors, settle } = await room(build.doc(line("one"), list("a"), line("last words")));
    const [a, b] = editors as [SatrainEditor, SatrainEditor];
    a.blocks.move(lastId(a), { startOf: "doc" });
    caret(b, 0);
    b.commands.toggleBulletList();
    await settle();
    expect(count(String(a.tiptap.state.doc), "last words")).toBe(1);
    expect(String(b.tiptap.state.doc)).toBe(String(a.tiptap.state.doc));
  });
});

const GONE: Readonly<Record<string, Case>> = {
  line: { page: [line("last words")], change: remove },
  "toggle, from its title": { page: [toggle("last words", "in it")], change: remove },
  "toggle, from inside": { page: [toggle("title", "last words")], change: remove },
  "table, from a cell": { page: [table], change: remove },
  "item of a list": {
    page: [list("a", "last words")],
    change: (e) =>
      void e.blocks.remove(e.tiptap.state.doc.lastChild?.lastChild?.attrs["id"] as BlockId),
  },
};

describe("EC-SYN-78 · somebody deletes a block while somebody else writes in it (steps)", () => {
  for (const [name, one] of Object.entries(GONE))
    for (const first of ["change", "typing"] as const)
      it(`a ${name}, ${first} first: a whole sentence comes back, a letter does not`, async () => {
        const page = await meet(one, WORDS, first);
        expect(count(page, WORDS), page).toBe(1);
        expect(await meet(one, "B", first)).not.toContain("B");
      });

  it("a line that was empty: also a letter comes back", async () => {
    const { editors, settle } = await room(build.doc(line("one"), build.p(), line("two")));
    const [a, b] = editors as [SatrainEditor, SatrainEditor];
    a.blocks.remove(a.tiptap.state.doc.child(1).attrs["id"] as BlockId);
    b.selection.set(6);
    b.commands.insertText("B");
    await settle();
    expect(String(a.tiptap.state.doc)).toBe(
      'doc(paragraph("one"), paragraph("B"), paragraph("two"))',
    );
  });
});

/**
 * Most of what 2 or 3 people do here is done before they see it of each other. What is written inside of words that
 * somebody erases goes with them, so these are seeds in which that does not happen (`docs/internals/collaboration.md`).
 */
describe("EC-SYN-79 · changes and undos at the same moment (steps)", () => {
  for (const people of [2, 3])
    it(`${people} people: one valid page, and no word is lost`, async () => {
      for (let seed = 1; seed <= 12; seed++) {
        const rand = seededRandom(seed * 7919);
        const { editors, settle } = await room(withLettersApart(nestedPage()), people);
        const first = editors[0] as SatrainEditor; // as-ok: two or three
        const witness = createWitness(rand, [], first.tiptap.state.doc.textContent);
        editors.forEach((e) => void witness.watch(e));
        for (let i = 0; i < 12 * people; i++) {
          const who = Math.floor(rand() * people);
          witness.act(editors[who] as SatrainEditor, who); // as-ok: one of them
          if (rand() < 0.4) await settle();
        }
        await settle();
        for (const e of editors) {
          expect(JSON.stringify(e.getJSON()), `seed ${seed}`).toBe(JSON.stringify(first.getJSON()));
          expect(flawOf(e), `seed ${seed}`).toBeNull();
        }
        const lost = witness.atTheEnd(first).filter((one) => one.includes("gone"));
        expect(lost, `seed ${seed}`).toEqual([]);
        for (const e of editors) e.destroy();
      }
    }, 60_000);
});
