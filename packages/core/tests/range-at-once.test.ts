// @vitest-environment jsdom
import fc from "fast-check";
import { expect, it } from "vitest";
import { build } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

const RUNS = Number(process.env["RUNS"] ?? 25);
const SEED = process.env["SEED"] ? { seed: Number(process.env["SEED"]) } : {};
const LINE = "abcdefghij";
const change = fc.record({
  from: fc.nat(10),
  size: fc.nat(10),
  how: fc.constantFrom("", "X", "YZ", "same", "bold", "CASE", "same!"),
});

it("EC-SYN-44 writing over my selection never takes a letter that I did not select", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(change, { minLength: 1, maxLength: 3 }),
      fc.nat(9),
      fc.integer({ min: 1, max: 10 }),
      fc.record({
        sort: fc.boolean(),
        offline: fc.boolean(),
        pending: fc.boolean(),
        back: fc.boolean(),
      }),
      async (changes, start, size, { sort, offline, pending, back }) => {
        const end = Math.min(LINE.length, start + size);
        const { editors, down } = await room(
          build.doc(build.p(build.text(LINE)), build.p(build.text("00"))),
        );
        const [a, b] = editors;
        if (!a || !b) throw new Error("Missing writer");
        if (offline) down.add(0).add(1);
        b.selection.set(LINE.length + 5);
        if (pending) b.commands.insertText("!");
        if (back) b.selection.set(1 + end, 1 + start);
        else b.selection.set(1 + start, 1 + end);
        for (const { from, size: length, how } of changes) {
          const { state, view } = a.tiptap;
          const last = 1 + (state.doc.firstChild?.content.size ?? 0);
          const [at, to] = [Math.min(1 + from, last), Math.min(1 + from + length, last)];
          const old = state.doc.textBetween(at, to);
          const known: Partial<Record<string, string>> = {
            same: old,
            bold: old,
            CASE: old.toUpperCase(),
            "same!": `${old}!`,
          };
          const text = known[how] ?? how;
          const marks = how === "bold" ? [state.schema.mark("bold")] : [];
          if (text) view.dispatch(state.tr.replaceWith(at, to, state.schema.text(text, marks)));
          else if (to > at) view.dispatch(state.tr.delete(at, to));
        }
        if (sort) a.blocks.sort("doc");
        down.delete(0);
        await pass(150);
        down.delete(1);
        await pass(150);
        const said = a.getText().toLowerCase();
        b.commands.insertText("*");
        await pass(150);
        expect(a.getJSON()).toEqual(b.getJSON());
        const now = a.getText().toLowerCase();
        const mine = LINE.slice(start, end);
        for (const letter of LINE)
          if (said.includes(letter) && !mine.includes(letter)) expect(now).toContain(letter);
        // While the line stays where it is, words that are all there are still selected.
        if (said.includes(mine) && !offline && !sort && changes.length === 1)
          expect(now).not.toContain(mine);
        for (const e of editors) e.destroy();
      },
    ),
    { numRuns: RUNS, ...SEED },
  );
}, 60_000);

it.each(["FGH", "XYZ"])(
  "EC-SYN-44 a line is moved and the end of my selection written again as %s while both were away: it does not grow",
  async (text) => {
    const { editors, down } = await room(
      build.doc(build.p(build.text(LINE)), build.p(build.text("00"))),
    );
    const [a, b] = editors;
    if (!a || !b) throw new Error("Missing writer");
    down.add(0).add(1);
    b.selection.set(1, 8);
    const { state, view } = a.tiptap;
    view.dispatch(state.tr.replaceWith(6, 9, state.schema.text(text)));
    a.blocks.sort("doc");
    down.delete(0);
    await pass(150);
    down.delete(1);
    await pass(150);
    expect(b.selection.get().text).toBe("abcde");
    b.commands.insertText("*");
    await pass(150);
    for (const e of editors) expect(e.getText()).toBe(`00\n\n*${text}ij`);
    for (const e of editors) e.destroy();
  },
);
