// @vitest-environment jsdom
import fc from "fast-check";
import { expect, it } from "vitest";
import { build, type SatrainEditor } from "../src/index.ts";
import { pass, room } from "./sync-room.ts";

const RUNS = Number(process.env["RUNS"] ?? 25);
const SEED = process.env["SEED"] ? { seed: Number(process.env["SEED"]) } : {};
const place = fc.nat(1000);
const AROUND = ["sort", "down", "move", "add"];
const acts = (...hows: string[]) =>
  fc.array(
    fc.record({
      how: fc.constantFrom(...hows),
      block: place,
      at: place,
      size: fc.integer({ min: 1, max: 5 }),
    }),
    { minLength: 1, maxLength: 4 },
  );
type Act = { how: string; block: number; at: number; size: number };

/** Every letter is there once in the whole test, so nothing can be taken for something else. */
function letters(): (count: number) => string {
  let next = 0x4e00;
  return (count) => String.fromCodePoint(...Array.from({ length: count }, () => next++));
}

function play(
  e: SatrainEditor,
  { how, block, at, size }: Act,
  make: (n: number) => string,
  gone: Set<string>,
): void {
  const list = e.blocks.list();
  const one = list[block % list.length];
  const other = list[at % list.length];
  if (!one || !other) return;
  const { state, view } = e.tiptap;
  const start = one.pos + 1;
  const length = state.doc.nodeAt(one.pos)?.content.size ?? 0;
  const from = start + (at % (length + 1));
  const to = Math.min(start + length, from + size);
  const erase = (): void => {
    for (const letter of state.doc.textBetween(from, to)) gone.add(letter);
  };
  if (how === "sort") e.blocks.sort("doc");
  else if (how === "down") e.blocks.sort("doc", { direction: "desc" });
  else if (how === "move") {
    if (one.id !== other.id) e.blocks.move(one.id, { after: other.id });
  } else if (how === "add")
    e.blocks.insert([{ type: "paragraph", text: make(size + 2) }], { before: one.id });
  else if (how === "split") {
    e.selection.set(from);
    e.tiptap.commands.splitBlock();
  } else if (how === "write") view.dispatch(state.tr.insertText(make(size), from));
  else if (to > from) {
    erase();
    view.dispatch(
      how === "erase" ? state.tr.delete(from, to) : state.tr.insertText(make(size), from, to),
    );
  }
}

it("EC-SRT-09 one sorts, moves and adds blocks while the other does anything: every letter is there once, and what was deleted is gone", async () => {
  await fc.assert(
    fc.asyncProperty(
      acts(...AROUND),
      acts(...AROUND, "split", "write", "write", "erase", "replace"),
      fc.boolean(),
      async (hers, his, isSheFirst) => {
        const make = letters();
        const first = Array.from({ length: 4 }, () => make(6));
        const { editors, down } = await room(
          build.doc(...first.map((w) => build.p(build.text(w)))),
        );
        const [a, b] = editors;
        if (!a || !b) throw new Error("Missing writer");
        down.add(0).add(1);
        const gone = new Set<string>();
        for (const one of hers) play(a, one, make, gone);
        for (const one of his) play(b, one, make, gone);
        const all = a.getText() + b.getText();
        const wanted = [...new Set(all.replace(/\s/g, ""))].filter((l) => !gone.has(l)).sort();
        down.delete(isSheFirst ? 0 : 1);
        await pass(150);
        down.clear();
        await pass(200);
        for (const e of editors) expect(e.sync?.pending.getSnapshot()).toBe(0);
        expect(a.getJSON()).toEqual(b.getJSON());
        expect([...a.getText().replace(/\s/g, "")].sort()).toEqual(wanted);
        for (const e of editors) e.destroy();
      },
    ),
    { numRuns: RUNS, ...SEED },
  );
}, 60_000);
