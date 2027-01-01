// @vitest-environment jsdom
import fc from "fast-check";
import { expect, it } from "vitest";
import { build, type SatrainEditor } from "../src/index.ts";
import { Fragment, type ProseNode, Slice } from "../src/kernel/index.ts";
import { pass, room } from "./sync-room.ts";

const RUNS = Number(process.env["RUNS"] ?? 25);
const SEED = process.env["SEED"] ? { seed: Number(process.env["SEED"]) } : {};
const mention = (label: string) => ({
  type: "mention",
  attrs: { targetId: label, label, kind: "user" },
});
const formula = (latex: string) => ({ type: "mathInline", attrs: { latex } });
const place = fc.double({ min: 0, max: 1, noNaN: true });
type Act = {
  readonly at: number;
  readonly put?: string;
  readonly say?: string;
  readonly bold?: string;
  readonly drop?: number;
  readonly lines?: string;
};
const act: fc.Arbitrary<Act> = fc.oneof(
  { weight: 3, arbitrary: fc.record({ at: place, put: fc.constantFrom("M", "منى", "x") }) },
  { weight: 2, arbitrary: fc.record({ at: place, put: fc.constantFrom("$x", "$y") }) },
  { weight: 3, arbitrary: fc.record({ at: place, say: fc.constantFrom("a", " x ", "!", "كلمة") }) },
  { weight: 1, arbitrary: fc.record({ at: place, bold: fc.constantFrom("b", "x") }) },
  { weight: 1, arbitrary: fc.record({ at: place, lines: fc.constantFrom("M", "منى") }) },
  { weight: 2, arbitrary: fc.record({ at: place, drop: fc.integer({ min: 1, max: 3 }) }) },
);

const says = ({ attrs, type }: ProseNode): string =>
  type.name === "mention" ? `@${attrs["label"]}` : String(attrs["latex"]);

function play(e: SatrainEditor, { at, put, say, bold, drop, lines }: Act): void {
  const { state, view } = e.tiptap;
  const size = state.doc.firstChild?.content.size ?? 0;
  const from = 1 + Math.round(at * size);
  if (drop) {
    view.dispatch(state.tr.delete(from, Math.min(1 + size, from + drop)));
    return;
  }
  if (say) {
    view.dispatch(state.tr.insertText(say, from));
    return;
  }
  const { schema } = state;
  if (lines) {
    const one = [schema.nodeFromJSON(mention(lines)), schema.text("cat", [schema.mark("bold")])];
    const two = schema.node("paragraph", {}, schema.text("dog"));
    const pasted = Fragment.from([schema.node("paragraph", {}, one), two]);
    view.dispatch(state.tr.replace(from, from, new Slice(pasted, 1, 1)));
    return;
  }
  const thing = bold
    ? schema.text(bold, [schema.mark("bold")])
    : schema.nodeFromJSON(put?.startsWith("$") ? formula(put.slice(1)) : mention(put ?? ""));
  view.dispatch(state.tr.insert(from, thing));
}

// Found at random once, and always tried since.
/** EC-SYN-102: a mention of "x" in front of an "x": in code both are an x. */
const ALIKE: Act[] = [
  { at: 0, bold: "x" },
  { at: 0, put: "x" },
];
/** EC-UND-34: an "a" goes and another one comes in its place: an undo of that brings back the first. */
const AGAIN: Act[] = [
  { at: 0, say: "a" },
  { at: 0.15, say: "a" },
  { at: 0, drop: 1 },
  { at: 0, say: "a" },
];
/** EC-SYN-103: erased words stay so when the rest of their line goes behind a paste of two lines. */
const ERASED: Act[] = [
  { at: 0, drop: 6 },
  { at: 0, lines: "M" },
];
const EXAMPLES = [ALIKE, AGAIN, ERASED].flatMap((acts): [Act[], number[]][] => [
  [acts, [0, 1]],
  [acts, [1, 0]],
]);

it("EC-SYN-79 whatever one writes in a line, all of it is there in its order when the other made it code", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(act, { minLength: 1, maxLength: 6 }),
      fc.constantFrom<number[]>([0, 1], [1, 0]),
      async (acts, order) => {
        const { editors, down } = await room(
          build.doc(build.p(build.text("one x two")), build.p()),
        );
        const [a, b] = editors;
        const first = a?.blocks.list()[0];
        if (!a || !b || !first) throw new Error("Missing editor or block");
        down.add(0);
        down.add(1);
        a.blocks.turnInto(first.id, "codeBlock");
        a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("]", 10));
        a.tiptap.view.dispatch(a.tiptap.state.tr.insertText("[", 1));
        for (const one of acts) play(b, one);
        const written = b.getText().trimEnd();
        for (const i of order) {
          down.delete(i);
          await pass(300);
        }
        const said = a.getText().trimEnd();
        for (const e of editors) {
          expect(e.sync?.pending.getSnapshot()).toBe(0);
          expect(e.getJSON()).toEqual(a.getJSON());
          e.destroy();
        }
        // The two signs of the other writer stand at the edges, or beside words written right there.
        expect(said.replace(/[[\]]/g, "").trimEnd()).toBe(written);
        expect(said.match(/[[\]]/g)).toHaveLength(2);
      },
    ),
    { numRuns: RUNS, examples: EXAMPLES, ...SEED },
  );
}, 60_000);

it("EC-SYN-86 after the other made the line code, typing goes on at the caret, and undo takes back only what is mine", async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.array(act, { minLength: 1, maxLength: 4 }),
      fc.constantFrom<number[]>([0, 1], [1, 0]),
      async (acts, order) => {
        const { editors, down } = await room(
          build.doc(build.p(build.text("one x two")), build.p()),
        );
        const [a, b] = editors;
        const first = a?.blocks.list()[0];
        if (!a || !b || !first) throw new Error("Missing editor or block");
        down.add(0);
        down.add(1);
        a.blocks.turnInto(first.id, "codeBlock");
        for (const one of acts) play(b, one);
        b.tiptap.commands.insertContentAt(3, [mention("M"), { type: "text", text: "z" }]);
        b.selection.set(5);
        const { doc } = b.tiptap.state;
        const end = doc.textBetween(5, doc.content.size, "\n\n", says);
        const begin = doc.textBetween(0, 5, "\n\n", says);
        for (const i of order) {
          down.delete(i);
          await pass(300);
        }
        b.tiptap.view.dispatch(b.tiptap.state.tr.insertText("\u00a7"));
        await pass(300);
        expect(a.getText().trimEnd()).toBe(`${begin}\u00a7${end}`.trimEnd());
        for (let i = 0; i < 20 && b.commands.undo(); i++);
        await pass(300);
        // (When mine was there first, it is the other one who wrote its words in place of a thing: they stay.)
        if (order[0] === 0) expect(a.getText().trimEnd()).toBe("one x two");
        for (const e of editors) {
          expect(e.getJSON()).toEqual(a.getJSON());
          e.destroy();
        }
      },
    ),
    { numRuns: RUNS, examples: EXAMPLES, ...SEED },
  );
}, 60_000);
