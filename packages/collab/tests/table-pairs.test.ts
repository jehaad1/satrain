// @vitest-environment jsdom
import { build, type SatrainEditor } from "@satrain/core";
import { seededRandom } from "@satrain/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { flawOf, OPS } from "../../core/tests/structure-ops.ts";
import { sleep } from "./helpers.ts";
import { memoryRooms, world } from "./rooms.ts";

const LETTERS = "abcdefghi";
const row = (words: string) => ({
  type: "tableRow",
  content: [...words].map((word) => ({
    type: "tableCell",
    content: [build.p(build.text(word))],
  })),
});
const content = build.doc(
  build.p(build.text("top")),
  { type: "table", content: [row("abc"), row("def"), row("ghi")] },
  build.p(build.text("last words")),
);
const CHANGES = "row column dropRow dropColumn moveRow header mergeCells splitCell type".split(" ");

const open: ReturnType<typeof world>[] = [];
afterEach(async () => {
  await Promise.all(open.splice(0).map((w) => w.end()));
});

/** The words of each cell, row by row. */
function cellsOf({ tiptap }: SatrainEditor): readonly (readonly string[])[] {
  const out: string[][] = [];
  tiptap.state.doc.descendants((node) => {
    if (node.type.name === "tableRow") out.push(node.children.map((cell) => cell.textContent));
    return true;
  });
  return out;
}

/** One person does `mine` and the other `theirs`, neither knows of it, and then both are back. What is wrong then? */
async function together(mine: string, theirs: string, seed: number): Promise<readonly string[]> {
  const rand = seededRandom(seed);
  const w = world({ store: memoryRooms() });
  open.push(w);
  const all = ["ada", "bob"].map((name) => w.join(name, { content }));
  const [a, b] = all.map(({ editor }) => editor);
  if (!a || !b) return ["nobody is here"];
  await vi.waitFor(
    () => {
      for (const { editor } of all) expect(editor.getText()).toContain("last words");
    },
    { timeout: 15_000 },
  );
  w.cut("ada");
  w.cut("bob");
  OPS[mine]?.(a, rand);
  OPS[theirs]?.(b, rand);
  w.back("ada");
  w.back("bob");
  const same = (): boolean => JSON.stringify(a.getJSON()) === JSON.stringify(b.getJSON());
  await sleep(2500); // both had their turn to repair it
  await vi.waitFor(async () => {
    await Promise.all(all.map(({ sync }) => sync.flush()));
    expect(same()).toBe(true);
  }, 10_000);

  const names = [mine, theirs];
  const table = cellsOf(a);
  const own = (cell: string): string => [...cell].filter((one) => LETTERS.includes(one)).join("");
  const words = a.getText().replace("top", "").replace("last words", "");
  const count = (letter: string): number => words.split(letter).length - 1;
  const problems: string[] = [];
  const flaw = flawOf(a);
  if (flaw) problems.push(flaw);
  if (!names.some((name) => name.startsWith("drop")))
    for (const one of LETTERS) if (count(one) === 0) problems.push(`${one} is gone`);
  // (What one types may hold the letter "d" too: "word".)
  for (const one of LETTERS)
    if (count(one) > 1 && !names.includes("type")) problems.push(`${one} is there twice`);
  if (!names.includes("mergeCells") && !names.includes("type"))
    for (const cell of table.flat())
      if (own(cell).length > 1) problems.push(`${own(cell)} are one cell`);
  const most = (name: string): number => 3 + names.filter((one) => one === name).length;
  const width = Math.max(0, ...table.map((cells) => cells.length));
  if (width > most("column")) problems.push(`${width} columns`);
  if (table.length > most("row")) problems.push(`${table.length} rows`);
  return problems.length === 0
    ? []
    : [`${mine} and ${theirs} (seed ${seed}): ${problems.join(", ")}\n${JSON.stringify(table)}`];
}

describe("EC-SYN-91 · two people who are away change one table, and come back", () => {
  it.each(CHANGES)(
    "%s, and everything else: nothing is lost, doubled or wider than it should be",
    async (mine) => {
      const rooms = CHANGES.flatMap((theirs) =>
        Array.from({ length: 2 }, () =>
          together(mine, theirs, Math.floor(Math.random() * 2 ** 31)),
        ),
      );
      expect((await Promise.all(rooms)).flat()).toEqual([]);
    },
    60_000,
  );
});
