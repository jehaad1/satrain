// @vitest-environment jsdom
import { seededRandom } from "@satrain/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";
import type { ProseNode, Transaction } from "../src/kernel/index.ts";
import { follow, linesAt } from "../src/sync/follow.ts";
import { lastLook } from "../src/sync/last-look.ts";
import { createLetterIds } from "../src/sync/letter-ids.ts";
import type { Range } from "../src/sync/ranges.ts";
import { sumOf } from "../src/sync/steps.ts";
import { flawOf } from "./structure-ops.ts";
import { room } from "./sync-room.ts";
import { linesWithWords, nestedPage, pageOf, UNDO_CASES } from "./undo-cases.ts";
import { createWitness } from "./witness.ts";

/** Parts of the undo that are taken out on purpose. */
const out = vi.hoisted(() => ({ wordsBack: false, lastLook: false }));
vi.mock("../src/sync/words-back.ts", async (load) => {
  const real = await load<typeof import("../src/sync/words-back.ts")>();
  const wordsBack: typeof real.wordsBack = (what, tr) => {
    if (!out.wordsBack) real.wordsBack(what, tr);
  };
  return { ...real, wordsBack };
});
vi.mock("../src/sync/last-look.ts", async (load) => {
  const real = await load<typeof import("../src/sync/last-look.ts")>();
  const look: typeof real.lastLook = (...what) => (out.lastLook ? 0 : real.lastLook(...what));
  return { ...real, lastLook: look };
});
afterEach(() => {
  out.wordsBack = false;
  out.lastLook = false;
});

const line = (words: string): JSONObject => build.p(build.text(words));

/** The page, an undo that does `undo` to it, and which of the words on it this step had written itself. */
function look(
  page: readonly JSONObject[],
  undo: (tr: Transaction, at: (words: string) => Range) => void,
  mine: readonly string[] = [],
  /** What is put back before the last look. */
  first: (tr: Transaction) => void = () => undefined,
): { readonly lines: readonly string[]; readonly found: number; readonly doc: ProseNode } {
  const editor = createEditor({ preset: "blocks", content: build.doc(...page) });
  const { state } = editor.tiptap;
  const at = (words: string): Range => {
    let from = -1;
    state.doc.descendants((node, pos) => {
      const i = node.isText ? (node.text?.indexOf(words) ?? -1) : -1;
      if (i >= 0) from = pos + i;
    });
    if (from < 0) throw new Error(`no "${words}"`);
    return { from, to: from + words.length };
  };
  const ids = createLetterIds();
  const wrote = mine
    .map(at)
    .flatMap(({ from, to }) =>
      linesAt(state.doc, [{ from, to }]).flatMap(({ node, start }) =>
        ids.of(node).filter((_, i) => start + i >= from && start + i < to),
      ),
    );
  const step = sumOf(ids, [{ wrote, took: [], made: [], removed: [], marked: [] }]);
  const undone = state.tr;
  undo(undone, at);
  // (New lines get their ids.)
  const { state: after, transactions } = state.applyTransaction(undone);
  for (const one of transactions) follow(ids, one);
  const { tr } = after;
  first(tr);
  const back = linesAt(state.doc, [{ from: 0, to: state.doc.content.size }]).map((place) => ({
    line: place.line,
    text: place.node.textContent,
    ids: ids.of(place.node),
  }));
  if (tr.docChanged) follow(ids, tr, back, true);
  const found = lastLook({ before: state.doc, ids, step }, transactions, tr);
  tr.doc.check();
  const lines: string[] = [];
  tr.doc.forEach((node) => void lines.push(node.textContent));
  editor.destroy();
  return { lines, found, doc: tr.doc };
}
const whole = ({ from, to }: Range): Range => ({ from: from - 1, to: to + 1 });

describe("EC-UND-24 · the last look after an undo: what others had on the page is still there", () => {
  it("a line that went with his words in it: they come back, mine do not", () => {
    const { lines, found } = look(
      [line("one"), line("mine BOB"), line("two")],
      (tr, at) => tr.delete(whole(at("mine BOB")).from, whole(at("mine BOB")).to),
      ["mine "],
    );
    expect(lines).toEqual(["one", "BOB", "two"]);
    expect(found).toBe(3);
  });

  it("a word in a line that stands goes back to its place", () => {
    const { lines } = look([line("one"), line("last BOB words")], (tr, at) =>
      tr.delete(at("BOB ").from, at("BOB ").to),
    );
    expect(lines).toEqual(["one", "last BOB words"]);
  });

  it("several words of one line go back in their order, also at its beginning and its end", () => {
    const { lines } = look([line("one"), line("a BOB b EVE c")], (tr, at) => {
      for (const words of ["c", "EVE ", "BOB ", "a "]) tr.delete(at(words).from, at(words).to);
    });
    expect(lines).toEqual(["one", "a BOB b EVE c"]);
  });

  it("a line the undo only moved is not written twice", () => {
    const { lines, found } = look([line("last BOB words"), line("one")], (tr, at) => {
      const { from, to } = whole(at("last BOB words"));
      const node = tr.doc.nodeAt(from);
      if (node) tr.delete(from, to).insert(tr.doc.content.size, node);
    });
    expect(lines).toEqual(["one", "last BOB words"]);
    expect(found).toBe(0);
  });

  it("what was put back already is not written twice", () => {
    const { lines, found } = look(
      [line("one"), line("last BOB words")],
      (tr, at) => tr.delete(at("BOB ").from, at("BOB ").to),
      [],
      (tr) => tr.insertText("BOB ", tr.doc.content.size - 6),
    );
    expect(lines).toEqual(["one", "last BOB words"]);
    expect(found).toBe(0);
  });

  it("one letter of his is missed although other lines have the same letter", () => {
    const { lines } = look([line("one"), line("last words e"), line("seen")], (tr, at) => {
      const { from, to } = whole(at("last words e"));
      const { schema } = tr.doc.type;
      tr.replaceWith(from, to, schema.node("paragraph", null, schema.text("last words")));
    });
    expect(lines).toEqual(["one", "last words e", "seen"]);
  });

  it("words in a cell of a table that went stand where the table was", () => {
    const cell = (words: string): JSONObject => build.node("tableCell", {}, line(words));
    const table = build.node("table", {}, build.node("tableRow", {}, cell("BOB"), cell("mine")));
    const { lines } = look(
      [line("one"), table, line("two")],
      (tr) => tr.delete(5, 5 + tr.doc.child(1).nodeSize),
      ["mine"],
    );
    expect(lines).toEqual(["one", "BOB", "two"]);
  });

  it("the title of a toggle that went becomes a line", () => {
    const toggle = build.node(
      "toggle",
      {},
      build.node("toggleSummary", {}, build.text("BOB")),
      build.node("toggleContent", {}, line("inside")),
    );
    const { lines } = look([line("one"), toggle, line("two")], (tr) =>
      tr.delete(5, 5 + tr.doc.child(1).nodeSize),
    );
    expect(lines).toEqual(["one", "BOB", "inside", "two"]);
  });

  it("a picture and a divider that went come back, with the words beside them", () => {
    const image = build.node("image", { src: "https://example.com/a.png" }, build.text("BOB"));
    const { found, doc } = look([line("one"), image, line("eve"), line("two")], (tr) =>
      tr.delete(5, 5 + tr.doc.child(1).nodeSize + tr.doc.child(2).nodeSize),
    );
    expect(doc.children.map((node) => `${node.type.name} ${node.textContent}`)).toEqual([
      "paragraph one",
      "image BOB",
      "paragraph eve",
      "paragraph two",
    ]);
    expect(found).toBe(4);
  });
});

describe("EC-UND-24 · the undo is broken on purpose, and the last look alone keeps the words of others", () => {
  /** Of the named cases: those after whose undo or redo a letter of his is missing. */
  const casesThatLose = async (): Promise<readonly string[]> => {
    const lose: string[] = [];
    for (const one of UNDO_CASES) {
      const { editors, settle } = await room(pageOf(one));
      const [a, b] = editors;
      if (!a || !b) throw new Error("two editors expected");
      one.change(a);
      await settle();
      one.caret(b);
      for (const letter of "BOB") b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(letter));
      await settle();
      const has = (): boolean =>
        (linesWithWords(a).join("").match(/[BO]/g) ?? []).length === "BOB".length;
      a.commands.undo();
      let isLost = !has();
      a.commands.redo();
      isLost ||= !has();
      if (isLost) lose.push(one.name);
      expect(flawOf(a), one.name).toBeNull();
    }
    return lose;
  };

  it("in the named cases", async () => {
    out.wordsBack = true;
    out.lastLook = true;
    // Without this the test would prove nothing.
    expect((await casesThatLose()).length).toBeGreaterThan(5);
    out.lastLook = false;
    expect(await casesThatLose()).toEqual([]);
  });

  /** Letters of others that undos and redos took away in random runs. */
  const lostAtRandom = async (seeds: readonly number[]): Promise<readonly string[]> => {
    const lost: string[] = [];
    for (const seed of seeds) {
      const rand = seededRandom(seed);
      const { editors, settle } = await room(nestedPage(), 3);
      const { act, problems } = createWitness(rand, []);
      // The broken undo also writes letters that had gone before it (with a block, say). They are nothing the page had:
      // the next undo or redo of the same person takes them again, and the last look knows them as letters of that step.
      const brought = [new Set<string>(), new Set<string>(), new Set<string>()];
      for (let i = 0; i < 60; i++) {
        const who = Math.floor(rand() * 3);
        const editor = editors[who] as SatrainEditor; // as-ok: three editors
        const before = editor.getText();
        act(editor, who);
        for (const p of problems.splice(0)) {
          const letters = / took (.*) away/.exec(p)?.[1] ?? "";
          const theirs = [...letters].filter((letter) => !brought[who]?.has(letter));
          if (theirs.length > 0) lost.push(`${seed}: ${p}`);
        }
        for (const letter of editor.getText())
          if (!before.includes(letter)) brought[who]?.add(letter);
        if (i % 4 === 0) await settle();
      }
      for (const e of editors) e.destroy();
    }
    return lost;
  };

  it("in random runs, and no undo stops with an error (EC-UND-28)", {
    timeout: 60_000,
  }, async () => {
    const runs = Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 0);
    // The first three stopped the library with an error: an attribute where text stands now, a caret behind the page.
    // In the others the broken undo takes words of others. New ones only when asked for: with half of the undo taken
    // out about 1 run in 3,000 is red.
    const seeds = [829, 950, 1050, 915850779, 1712644739, 8572664, 1115358219, 60610365];
    out.wordsBack = true;
    out.lastLook = true;
    while (seeds.length < runs) seeds.push(Math.floor(Math.random() * 2 ** 31));
    // Without this the test would prove nothing.
    expect((await lostAtRandom(seeds)).length).toBeGreaterThan(0);
    out.lastLook = false;
    expect(await lostAtRandom(seeds)).toEqual([]);
  });
});
