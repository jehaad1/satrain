// @vitest-environment jsdom
import { build } from "@satrain/core";
import { seededRandom } from "@satrain/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hunt, none } from "../../core/tests/hunt.ts";
import { flawOf } from "../../core/tests/structure-ops.ts";
import {
  behindCaret,
  blockWith,
  caretBehind,
  cellsOf,
  linesWithWords,
  nestedPage,
  pageOf,
  plainPage,
  UNDO_CASES,
} from "../../core/tests/undo-cases.ts";
import { TWO_PEOPLE } from "../../core/tests/undo-ops.ts";
import { createWitness, withLettersApart } from "../../core/tests/witness.ts";
import { sleep } from "./helpers.ts";
import { world } from "./rooms.ts";

/**
 * Yjs draws a number for each author, and who comes first at one place goes by it. So a red run says which they were,
 * and `SATRAIN_FUZZ_CLIENTS` (with commas) gives the same ones again.
 */
const next = vi.hoisted(() => ({ client: 0 }));
vi.mock("yjs", async (original) => {
  const yjs = await original<typeof import("yjs")>();
  class Doc extends yjs.Doc {
    constructor(...of: ConstructorParameters<typeof yjs.Doc>) {
      super(...of);
      if (next.client > 0) this.clientID = next.client;
      next.client = 0;
    }
  }
  return { ...yjs, Doc };
});
const clientsFor = (people: number): readonly number[] => {
  const asked = (process.env["SATRAIN_FUZZ_CLIENTS"] ?? "").split(",").map(Number).filter(Boolean);
  return Array.from(
    { length: people },
    (_, i) => asked[i] ?? 1 + Math.floor(Math.random() * (2 ** 32 - 1)),
  );
};
const RUNS = Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 0) || 6;
const { doc, h, p, text } = build;
let w: ReturnType<typeof world>;
afterEach(() => w?.end());

const start = () =>
  doc(
    h(1, text("Plan")),
    p(text("first words")),
    build.tasks([false, p(text("a"))], [true, p(text("b"))]),
    p(text("last words")),
  );

/** The cases of `UNDO_CASES` and `TWO_PEOPLE` have the rows EC-UND-13 to EC-UND-20, EC-UND-25, EC-UND-29, EC-UND-30 and EC-UND-31 in `edge-cases.md`. */
describe("EC-SYN-49 · an undo never takes away what somebody else wrote (Yjs)", () => {
  for (const one of UNDO_CASES)
    it(`${one.name}: his words stay with the undo and the redo`, async () => {
      const { change, caret, undone, redone, cells } = one;
      w = world();
      const a = w.join("ada", { content: pageOf(one) }).editor;
      const b = w.join("bob").editor;
      const same = async (): Promise<void> => {
        await vi.waitFor(
          () => expect(JSON.stringify(b.getJSON())).toBe(JSON.stringify(a.getJSON())),
          { timeout: 4000 },
        );
      };
      await vi.waitFor(() => expect(linesWithWords(b)).toContain("three"), { timeout: 4000 });
      change(a);
      await sleep(20);
      await same();
      caret(b);
      for (const letter of "BOB") b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(letter));
      await vi.waitFor(() => expect(a.getText()).toContain("BOB"));
      a.commands.undo();
      expect(linesWithWords(a)).toEqual(undone);
      await same();
      expect(behindCaret(b, 3)).toBe("BOB");
      if (cells) expect(cellsOf(a)).toEqual(cells);
      a.commands.redo();
      expect(linesWithWords(a)).toEqual(redone);
      await same();
      expect(behindCaret(b, 3)).toBe("BOB");
      a.commands.undo();
      await same();
      // In the middle of his word, and the words go on there.
      b.selection.set(b.tiptap.state.selection.from - 1);
      a.commands.redo();
      await same();
      expect(behindCaret(b, 2)).toBe("BO");
      b.tiptap.view.dispatch(b.tiptap.state.tr.insertText("x"));
      await same();
      expect(linesWithWords(a)).toEqual(redone.map((line) => line.replace("BOB", "BOxB")));
      expect(flawOf(a)).toBeNull();
    });

  for (const [name, act] of TWO_PEOPLE)
    it(name, async () => {
      w = world();
      const a = w.join("ada", { content: plainPage() }).editor;
      const b = w.join("bob").editor;
      await vi.waitFor(() => expect(linesWithWords(b)).toContain("three"), { timeout: 4000 });
      await act(a, b, async () => {
        await vi.waitFor(
          () => expect(JSON.stringify(b.getJSON())).toBe(JSON.stringify(a.getJSON())),
          { timeout: 4000 },
        );
        await sleep(20);
      });
    });

  it("my undo meets somebody moving the block: a redo does not write the words a second time", async () => {
    w = world();
    const long = "a long line ".repeat(9);
    const content = doc(p(text("one")), p(text(long)), p(text("three")));
    const a = w.join("ada", { content }).editor;
    const b = w.join("bob").editor;
    const same = (): Promise<void> =>
      vi.waitFor(() => expect(JSON.stringify(b.getJSON())).toBe(JSON.stringify(a.getJSON())));
    await vi.waitFor(() => expect(linesWithWords(b)).toContain("three"), { timeout: 4000 });
    caretBehind(a, "three");
    a.tiptap.view.dispatch(a.tiptap.state.tr.insertText(" ABC"));
    await same();
    // They change places. The short line is the one that is written again, with the words he still sees in it.
    a.commands.undo();
    b.blocks.move(blockWith(b, long).id, { after: blockWith(b, "three ABC").id });
    expect(linesWithWords(a)).toContain("three");
    await same();
    expect(linesWithWords(a)).toContain("three ABC");
    a.commands.redo();
    expect(linesWithWords(a)).toContain("three ABC");
    await same();
    expect(linesWithWords(b)).toContain("three ABC");
  });

  const pages = [
    ["", start],
    [" in lists, a table and a toggle", nestedPage],
  ] as const;
  for (const [where, page] of pages)
    for (const people of [2, 3])
      it(
        `${people} people change and undo at random${where}`,
        async () => {
          const name = `yjs people=${people} page=${where ? "nested" : "plain"}`;
          await hunt(name, RUNS, async ({ seed, run, isApart, note }) => {
            await w?.end();
            const rand = seededRandom(seed);
            w = world();
            const content = isApart ? withLettersApart(page()) : page();
            const clients = clientsFor(people);
            note(`clients=${clients.join()}`);
            const all = clients.map((client, i) => {
              next.client = client;
              return w.join(`p${i}`, { content });
            });
            await vi.waitFor(() => {
              for (const { editor } of all) expect(editor.getText().length).toBeGreaterThan(20);
            });
            const log: string[] = [];
            const witness = createWitness(rand, log, all[0]?.editor.tiptap.state.doc.textContent);
            const { told, act, problems, atTheEnd } = witness;
            const { watch, watchCaret, watchNet, watchUndo } = witness;
            all.forEach(({ editor }, who) => {
              watch(editor);
              watchCaret(editor, who);
              watchNet(editor, who);
              watchUndo(editor, who);
            });
            const about = (): string =>
              `seed ${seed}, run ${run}, clients ${clients.join()}\n${told()}`;
            for (let i = 0; i < 20 * people; i++) {
              const who = Math.floor(rand() * people);
              const editor = all[who]?.editor;
              if (editor) act(editor, who);
              await sleep(rand() < 0.7 ? 4 : 0);
              none(problems, about());
            }
            await vi.waitFor(
              async () => {
                await Promise.all(all.map(({ sync }) => sync.flush()));
                const states = new Set(all.map(({ editor }) => JSON.stringify(editor.getJSON())));
                expect(states.size, about()).toBe(1);
                for (const { editor } of all) expect(flawOf(editor), about()).toBeNull();
                for (const { editor } of all.slice(0, 1)) none(atTheEnd(editor), about());
              },
              { timeout: 8000, interval: 60 },
            );
          });
        },
        Math.max(60_000, RUNS * 4000),
      );
});
