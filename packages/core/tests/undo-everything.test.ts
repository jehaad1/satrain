// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { arbitraryDoc, press, seededRandom, selectText, type } from "@satrain/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CLOSE_AFTER_META } from "../src/events/types.ts";
import { build, createEditor, type SatrainEditor } from "../src/index.ts";
import { closeHistory, type Transaction, undoDepth } from "../src/kernel/index.ts";
import { landingAt, placeBlocks } from "../src/placement/index.ts";
import { OPS } from "./structure-ops.ts";

/**
 * A page is written with everything a person has: letters, keys, commands, drags and pastes from other apps. Then every
 * step is undone, and every step redone. Undone to the end it is the page that was opened, redone to the end the page
 * that was written, and on the way there every page is met again. Ids and the state of each block count.
 */
const RUNS = Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 60);
const FIRST = Number(process.env["SATRAIN_FUZZ_SEED"] ?? 1);
const STEPS = 24;

const PASTES = ["google-docs", "word", "notion", "outlook", "web", "excel", "sheets"].map(
  (name) =>
    [
      name,
      readFileSync(
        resolve(import.meta.dirname, "../../../fixtures/clipboard", `${name}.html`),
        "utf8",
      ),
    ] as const,
);
const KEYS = [
  ["Enter", {}],
  ["Enter", { shift: true }],
  ["Enter", { mod: true }],
  ["Backspace", {}],
  ["Delete", {}],
  ["Tab", {}],
  ["Tab", { shift: true }],
  ["Escape", {}],
  ["a", { mod: true }],
  ["ArrowUp", { shift: true }],
  ["ArrowDown", { shift: true }],
  ["ArrowUp", { mod: true, shift: true }],
  ["ArrowDown", { mod: true, shift: true }],
  ["d", { mod: true }],
] as const;
/** Begins a list, a title, a quote, a code block, a rule or a formula while it is typed. */
const TYPED = ["- ", "1. ", "[] ", "[x] ", "# ", "> ", "```js ", "---", "**b** ", "`c` ", "$x$ "];

type Rand = () => number;
const pick = <T>(list: readonly T[], rand: Rand): T => {
  const one = list[Math.floor(rand() * list.length)];
  if (one === undefined) throw new Error("an empty list");
  return one;
};

/** One thing a person does, and its name for the report. */
function step(e: SatrainEditor, rand: Rand): string {
  const { state, view } = e.tiptap;
  const kind = rand();
  if (kind < 0.3) {
    const [key, mods] = pick(KEYS, rand);
    press(e, key, mods);
    return `press ${Object.keys(mods).join("-")} ${key}`;
  }
  if (kind < 0.42) {
    const text = pick(TYPED, rand);
    type(e, text);
    return `type ${text}`;
  }
  if (kind < 0.55) {
    const blocks: number[] = [];
    state.doc.descendants((n, pos) => {
      if (n.attrs["id"]) blocks.push(pos);
    });
    const from = pick(blocks, rand);
    const span = { from, to: from + (state.doc.nodeAt(from)?.nodeSize ?? 0) };
    const pos = Math.floor(rand() * (state.doc.content.size + 1));
    const inside = pos > span.from && pos < span.to;
    const at = inside || state.doc.resolve(pos).parent.inlineContent;
    const landing = at ? null : landingAt(state.doc, span, pos);
    const tr = landing && !landing.noop && placeBlocks(state, span, landing);
    if (tr) view.dispatch(tr);
    return `drag ${from} to ${pos}`;
  }
  if (kind < 0.62) {
    const [name, html] = pick(PASTES, rand);
    e.clipboard.paste({ html });
    return `paste ${name}`;
  }
  const name = pick(
    Object.keys(OPS).filter((op) => op !== "undo" && op !== "redo"),
    rand,
  );
  OPS[name]?.(e, rand);
  return name;
}

/** What is wrong with the way back and forth of one seed, or `null`. */
function fault(seed: number): string | null {
  const rand = seededRandom(seed);
  const [content] = fc.sample(arbitraryDoc({ ids: true, maxBlocks: 5 }), { seed, numRuns: 1 });
  const host = document.createElement("div");
  document.body.append(host);
  const e = createEditor({ preset: "blocks", content: content as never });
  const trail: string[] = [];
  // Written at one go, what follows closely is one step (and may cancel out); written slowly, each is its own.
  const slowly = seed % 2 === 0;
  const say = (what: string): string => `seed ${seed}: ${what}, after ${trail.join(" > ")}`;
  try {
    e.mount(host);
    e.focus("start");
    const page = () => e.tiptap.state.doc;
    const start = page();
    for (let i = 0; i < STEPS; i++) {
      if (slowly) e.tiptap.view.dispatch(closeHistory(e.tiptap.state.tr));
      const [before, steps] = [page(), undoDepth(e.tiptap.state)];
      trail.push(step(e, rand));
      if (slowly && page().eq(before) && undoDepth(e.tiptap.state) > steps)
        return say("a step to undo that changed nothing");
    }
    page().check();
    const end = page();
    const back = [end];
    while (e.commands.undo()) {
      if (slowly && page().eq(back[back.length - 1] ?? end))
        return say(`undo ${back.length} does nothing`);
      page().check();
      back.push(page());
      if (back.length > 200) return say("undo never ends");
    }
    if (!page().eq(start)) return say("undone to the end it is another page");
    for (let i = back.length - 2; i >= 0; i--) {
      if (!e.commands.redo()) return say(`${i + 1} steps are not redone`);
      if (!page().eq(back[i] ?? end)) return say(`redo ${back.length - 1 - i} is another page`);
    }
    if (e.commands.redo()) return say("there is more to redo than was undone");
    return null;
  } catch (error) {
    return say(`threw ${String(error).slice(0, 200)}`);
  } finally {
    e.destroy();
    host.remove();
  }
}

describe("EC-UND-27 everything undone, everything redone", { timeout: 600_000 }, () => {
  it(`${RUNS} pages, seeds ${FIRST} to ${FIRST + RUNS - 1}`, () => {
    const faults: string[] = [];
    for (let seed = FIRST; seed < FIRST + RUNS; seed++) {
      const found = fault(seed);
      if (found) faults.push(found);
    }
    expect(faults).toEqual([]);
  });
});

describe("EC-UND-26 a change that changes nothing", () => {
  it("is no step to undo, and what could be redone still can", () => {
    const { p, text, toggle } = build;
    const e = createEditor({
      preset: "blocks",
      content: build.doc(toggle([text("title")], p(text("in"))), p(text("word"))),
    });
    e.selection.set(2);
    e.commands.toggleHeading({ level: 2 });
    e.commands.toggleBulletList();
    expect(undoDepth(e.tiptap.state)).toBe(0);
    selectText(e, "word");
    e.tiptap.commands.insertContent("other");
    const written = e.tiptap.state.doc;
    e.commands.undo();
    selectText(e, "wo");
    e.tiptap.view.dispatch(e.tiptap.state.tr.insertText("wo"));
    expect(e.commands.redo()).toBe(true);
    expect(e.tiptap.state.doc.eq(written)).toBe(true);
    expect(undoDepth(e.tiptap.state)).toBe(1);
    e.destroy();
  });

  it.each([
    ["closeHistory", closeHistory],
    ["CLOSE_AFTER_META", (tr: Transaction) => tr.setMeta(CLOSE_AFTER_META, true)],
  ])("but a step that it was marked to end is over (%s)", (_name, mark) => {
    const e = createEditor({ preset: "blocks", content: build.doc(build.p(build.text("word"))) });
    const write = (letter: string) => e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(letter));
    e.selection.set(5);
    write("a");
    write("b");
    expect(undoDepth(e.tiptap.state)).toBe(1);
    const { tr, doc } = e.tiptap.state;
    e.tiptap.view.dispatch(mark(tr.replaceWith(0, doc.child(0).nodeSize, doc.child(0))));
    e.selection.set(7);
    write("c");
    expect(undoDepth(e.tiptap.state)).toBe(2);
    e.commands.undo();
    expect(e.tiptap.state.doc.textContent).toBe("wordab");
    e.destroy();
  });

  it("nor does it take away the places of older steps (seed 1736: a table put in the place of itself)", () => {
    const { p, text, node } = build;
    const cell = node("tableCell", {}, p(text("cell")));
    const e = createEditor({
      preset: "blocks",
      content: build.doc(p(text("word")), node("table", {}, node("tableRow", {}, cell))),
    });
    const start = e.tiptap.state.doc;
    selectText(e, "cell");
    e.tiptap.commands.insertContent("other");
    const written = e.tiptap.state.doc;
    const { tr, doc } = e.tiptap.state;
    const table = doc.child(1);
    const at = doc.child(0).nodeSize;
    e.tiptap.view.dispatch(tr.replaceWith(at, at + table.nodeSize, table));
    expect(undoDepth(e.tiptap.state)).toBe(1);
    e.commands.undo();
    expect(e.tiptap.state.doc.eq(start)).toBe(true);
    e.commands.redo();
    expect(e.tiptap.state.doc.eq(written)).toBe(true);
    e.destroy();
  });

  it("and what the engine adds to a change (the id of a new line) belongs to its step", () => {
    const { p, text } = build;
    const e = createEditor({ preset: "blocks", content: build.doc(p(text("word"))) });
    const start = e.tiptap.state.doc;
    for (const block of e.blocks.list()) e.blocks.remove(block.id);
    expect(e.tiptap.state.doc.firstChild?.attrs["id"]).toBeTruthy();
    expect(undoDepth(e.tiptap.state)).toBe(1);
    e.tiptap.view.dispatch(e.tiptap.state.tr.insertText("a", 1));
    expect(undoDepth(e.tiptap.state)).toBe(2);
    e.commands.undo();
    e.commands.undo();
    expect(e.tiptap.state.doc.eq(start)).toBe(true);
    e.destroy();
  });
});
