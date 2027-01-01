// @vitest-environment jsdom
import { seededRandom } from "@satrain/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryAuthority } from "../src/engine.ts";
import {
  build,
  createContentEngine,
  createEditor,
  openOtSync,
  type SatrainEditor,
} from "../src/index.ts";
import { hunt, none } from "./hunt.ts";
import { flawOf } from "./structure-ops.ts";
import {
  behindCaret,
  cellsOf,
  linesWithWords,
  nestedPage,
  pageOf,
  plainPage,
  UNDO_CASES,
} from "./undo-cases.ts";
import { TWO_PEOPLE } from "./undo-ops.ts";
import { createWitness, withLettersApart } from "./witness.ts";

const RUNS = Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 0) || 25;
const engine = createContentEngine({ preset: "blocks" });
const open: SatrainEditor[] = [];
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
  vi.useRealTimers();
});
const pass = (ms: number): Promise<void> => vi.advanceTimersByTimeAsync(ms).then(() => undefined);

const { doc, h, p, text } = build;
const start = () =>
  engine.load(
    doc(
      h(1, text("Plan")),
      p(text("first words")),
      build.tasks([false, p(text("a"))], [true, p(text("b"))]),
      p(text("last words")),
    ),
  ).json;

async function join(authority: ReturnType<typeof createMemoryAuthority>, name: string) {
  const sync = await openOtSync({
    transport: authority,
    clientId: name,
    retryMs: { min: 2, max: 8 },
  });
  const editor = createEditor({ preset: "blocks", sync });
  const el = document.createElement("div");
  document.body.append(el);
  editor.mount(el);
  open.push(editor);
  return editor;
}

describe("EC-SYN-49 · an undo never takes away what somebody else wrote (OT)", () => {
  for (const one of UNDO_CASES)
    it(`${one.name}: his words stay with the undo and the redo`, async () => {
      const { change, caret, undone, redone, cells } = one;
      const authority = createMemoryAuthority(
        engine.compiled.schema,
        engine.load(pageOf(one)).json,
      );
      const [a, b] = [await join(authority, "ada"), await join(authority, "bob")];
      const same = async (): Promise<void> => {
        await pass(200);
        expect(JSON.stringify(b.getJSON())).toBe(JSON.stringify(a.getJSON()));
      };
      await same();
      change(a);
      await same();
      caret(b);
      for (const letter of "BOB") b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(letter));
      await same();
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
      const authority = createMemoryAuthority(
        engine.compiled.schema,
        engine.load(plainPage()).json,
      );
      const [a, b] = [await join(authority, "ada"), await join(authority, "bob")];
      await act(a, b, async () => {
        await pass(200);
        expect(JSON.stringify(b.getJSON())).toBe(JSON.stringify(a.getJSON()));
      });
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
          const name = `ot people=${people} page=${where ? "nested" : "plain"}`;
          await hunt(name, RUNS, async ({ seed, run, isApart }) => {
            for (const e of open.splice(0)) e.destroy();
            const rand = seededRandom(seed);
            const authority = createMemoryAuthority(
              engine.compiled.schema,
              engine.load(isApart ? withLettersApart(page()) : page()).json,
            );
            const all: SatrainEditor[] = [];
            for (let i = 0; i < people; i++) all.push(await join(authority, `p${i}`));
            await pass(20);
            const log: string[] = [];
            const { told, act, problems, watchCaret, watchNet, watchUndo, atTheEnd } =
              createWitness(rand, log, all[0]?.tiptap.state.doc.textContent);
            all.forEach((e, who) => {
              watchCaret(e, who);
              watchNet(e, who);
              watchUndo(e, who);
            });
            const about = (): string => `seed ${seed}, run ${run}\n${told()}`;
            for (let i = 0; i < 20 * people; i++) {
              const who = Math.floor(rand() * people);
              const editor = all[who];
              try {
                if (editor) act(editor, who);
              } catch (error) {
                throw new Error(about(), { cause: error });
              }
              await pass(rand() < 0.7 ? 30 : Math.floor(rand() * 900));
              none(problems, about());
            }
            await pass(6000);
            const states = new Set(all.map((e) => JSON.stringify(e.getJSON({ compact: false }))));
            expect(states.size, about()).toBe(1);
            for (const e of all) expect(flawOf(e), about()).toBeNull();
            for (const e of all.slice(0, 1)) none(atTheEnd(e), about());
          });
        },
        Math.max(60_000, RUNS * 1500),
      );

  it.each([20, 150])(
    "EC-SYN-93 %i blocks that somebody else brought back first are there once after my undo",
    async (count) => {
      const lines = Array.from({ length: count }, (_, i) => p(text(`line ${i}`)));
      const authority = createMemoryAuthority(
        engine.compiled.schema,
        engine.load(doc(p(text("top")), ...lines, p(text("last words")))).json,
      );
      const [a, b] = [await join(authority, "ada"), await join(authority, "bob")];
      await pass(200);
      const blocks = a.tiptap.getJSON().content ?? [];
      const { doc: page } = a.tiptap.state;
      const from = page.child(0).nodeSize;
      const to = page.content.size - (page.lastChild?.nodeSize ?? 0);
      a.tiptap.commands.deleteRange({ from, to });
      await pass(200);
      b.tiptap.commands.insertContentAt(from, blocks.slice(1, -1));
      await pass(200);
      a.commands.undo();
      await pass(200);
      const ids = (a.tiptap.getJSON().content ?? []).map((node) => node.attrs?.["id"]);
      expect(new Set(ids).size).toBe(ids.length);
      expect(a.getText().match(/line 7\b/g)).toHaveLength(1);
      expect(a.getText()).toBe(b.getText());
    },
  );

  it("EC-SYN-96 my words went with one line and came back in another: my undo still takes them", async () => {
    const authority = createMemoryAuthority(engine.compiled.schema, start());
    const [a, b, c] = [
      await join(authority, "ada"),
      await join(authority, "bob"),
      await join(authority, "eve"),
    ];
    await pass(200);
    const put = (e: SatrainEditor, line: string, offset: number): number => {
      let at = 0;
      e.tiptap.state.doc.descendants((node, pos) => {
        if (node.isTextblock && node.textContent === line) at = pos + 1 + offset;
      });
      e.tiptap.commands.setTextSelection(at);
      return at;
    };
    put(a, "last words", 7);
    for (const letter of "ADA") a.tiptap.view.dispatch(a.tiptap.state.tr.insertText(letter));
    await pass(200);
    put(c, "last woADArds", 5);
    c.tiptap.commands.splitBlock();
    await pass(200);
    const from = put(b, "woADArds", 0);
    b.tiptap.commands.deleteRange({ from, to: from + 8 });
    await pass(200);
    expect(a.getText()).not.toContain("ADA");
    c.commands.undo();
    await pass(200);
    b.commands.undo();
    await pass(200);
    expect(a.getText()).toContain("woADArds");
    a.commands.undo();
    await pass(200);
    expect(a.getText()).toContain("words");
    expect(a.getText()).not.toContain("ADA");
    expect(b.getText()).toBe(a.getText());
  });

  it("EC-SYN-94 one or two letters go with a line that a redo joins again, and are still the undo of who wrote them", async () => {
    for (const words of ["x", "xy"]) {
      const authority = createMemoryAuthority(engine.compiled.schema, start());
      const [a, b] = [await join(authority, `ada${words}`), await join(authority, `bob${words}`)];
      await pass(200);
      const caretIn = (e: SatrainEditor, at: string, offset: number): void => {
        let pos = 0;
        e.tiptap.state.doc.descendants((node, from) => {
          if (node.isTextblock && node.textContent === at) pos = from + 1 + offset;
        });
        e.tiptap.commands.setTextSelection(pos);
      };
      // Everything from the middle of one line to the start of another one goes, and comes back.
      let [from, to] = [0, 0];
      a.tiptap.state.doc.descendants((node, pos) => {
        if (node.textContent === "first words" && node.isTextblock) from = pos + 6;
        if (node.textContent === "last words" && node.isTextblock) to = pos + 6;
      });
      a.tiptap.commands.deleteRange({ from, to });
      await pass(200);
      a.commands.undo();
      await pass(200);
      caretIn(b, "last words", 0); // inside what the redo takes away
      for (const letter of words) b.tiptap.view.dispatch(b.tiptap.state.tr.insertText(letter));
      await pass(200);
      a.commands.redo();
      await pass(200);
      expect(b.getText()).toContain(words);
      const joined = b.getText();
      b.commands.undo();
      await pass(200);
      expect(b.getText()).toBe(joined.replace(words, ""));
      expect(a.getText()).toBe(b.getText());
    }
  });
});
