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
  size: fc.nat(4),
  words: fc.constantFrom("", "X", "YZ", "same", "bold"),
});

it("EC-SYN-44 the caret stays beside its letter whatever somebody else writes in the same line", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(change, { minLength: 1, maxLength: 3 }),
      fc.integer({ min: 1, max: 9 }),
      fc.boolean(),
      fc.boolean(),
      async (changes, at, isSorted, isMineToo) => {
        const { editors, down } = await room(
          build.doc(build.p(build.text(LINE)), build.p(build.text("00"))),
        );
        const [a, b] = editors;
        if (!a || !b) throw new Error("Missing writer");
        down.add(0).add(1);
        for (const { from, size, words } of changes) {
          const { state, view } = a.tiptap;
          const end = 1 + (state.doc.firstChild?.content.size ?? 0);
          const [start, to] = [Math.min(1 + from, end), Math.min(1 + from + size, end)];
          const old = state.doc.textBetween(start, to);
          const text = words === "same" || words === "bold" ? old : words;
          const { schema, tr } = state;
          const marks = words === "bold" ? [schema.mark("bold")] : [];
          if (text) view.dispatch(tr.replaceWith(start, to, schema.text(text, marks)));
          else if (to > start) view.dispatch(tr.delete(start, to));
        }
        if (isSorted) a.blocks.sort("doc");
        // Something of mine is unsent in another line.
        b.selection.set(LINE.length + 5);
        b.commands.insertText("!");
        b.selection.set(1 + at);
        if (isMineToo) b.commands.insertText("?");
        down.delete(0);
        await pass(150);
        down.delete(1);
        await pass(150);
        b.commands.insertText("*");
        await pass(150);
        expect(a.getJSON()).toEqual(b.getJSON());
        const said = a.getText();
        if (isMineToo) expect(said).toContain("?*");
        const [before = "", behind = ""] = [LINE[at - 1], LINE[at]];
        const isHere = (letter: string): boolean => said.includes(letter);
        if (!isMineToo && (isHere(before) || isHere(behind)))
          expect(said.includes(`${before}*`) || said.includes(`*${behind}`)).toBe(true);
        for (const e of editors) e.destroy();
      },
    ),
    { numRuns: RUNS, ...SEED },
  );
}, 60_000);
