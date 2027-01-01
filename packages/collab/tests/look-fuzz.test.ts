// @vitest-environment jsdom
import { build, type SatrainEditor } from "@satrain/core";
import { seededRandom } from "@satrain/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { edgeKeys } from "../../core/src/features/behaviors/edge-keys.ts";
import { hunt, none } from "../../core/tests/hunt.ts";
import { sleep } from "./helpers.ts";
import { memoryRooms, world } from "./rooms.ts";

const RUNS = Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 0) || 12;
const LINES = ["abcdefgh", "ijklmnop", "qrstuvwx"];
const ALL = LINES.join("");
const { doc, p, text } = build;
/** A repair waits for its turn, up to 1.5 s with three people: so many looks in a row have to be the same, ms apart. */
const [STILL, LOOK_MS] = [60, 30];

let w: ReturnType<typeof world> | null = null;
let people: readonly ReturnType<ReturnType<typeof world>["join"]>[] = [];
beforeAll(async () => {
  await edgeKeys.load();
});
afterEach(async () => {
  await w?.end();
  w = null;
});

const open = async (): Promise<readonly SatrainEditor[]> => {
  const room = world({ store: memoryRooms(), lag: () => 0, onError: () => undefined });
  w = room;
  const content = doc(...LINES.map((line) => p(text(line))));
  people = ["ada", "bob", "cleo"].map((name) => room.join(name, { content }));
  await vi.waitFor(
    () => {
      for (const { editor } of people) expect(editor.getText()).toContain("qrstuvwx");
    },
    { timeout: 5000 },
  );
  return people.map(({ editor }) => editor);
};
const settle = async (): Promise<void> => {
  let last = "";
  for (let i = 0, still = 0; i < 400 && still < STILL; i++) {
    await sleep(LOOK_MS);
    await Promise.all(people.map(({ sync }) => sync.flush()));
    const now = people.map(({ editor }) => JSON.stringify(editor.getJSON()));
    still = new Set(now).size === 1 && now.join() === last ? still + 1 : 0;
    last = now.join();
  }
};

interface Line {
  readonly at: number;
  readonly size: number;
  readonly words: string;
}
function linesOf({ tiptap }: SatrainEditor): readonly Line[] {
  const out: Line[] = [];
  tiptap.state.doc.descendants((node, pos) => {
    if (node.isTextblock)
      out.push({ at: pos + 1, size: node.content.size, words: node.textContent });
  });
  return out;
}
/** The page as text: a line each, and what is bold in brackets. */
function look({ tiptap }: SatrainEditor): string {
  const out: string[] = [];
  tiptap.state.doc.descendants((node) => {
    if (!node.isTextblock) return;
    let line = "";
    node.forEach((child) => {
      line += child.marks.length > 0 ? `[${child.text}]` : child.text;
    });
    out.push(line);
  });
  return out.join("|");
}
const sorted = (letters: string): string =>
  [...letters.replace(/[^a-z]/g, "")].sort((a, b) => (a < b ? -1 : 1)).join("");
const boldOf = (page: string): string => sorted((page.match(/\[[^\]]*\]/g) ?? []).join(""));

const KINDS = ["enter", "enter", "join", "type", "heading", "move", "move", "undo"] as const;
type Kind = (typeof KINDS)[number];
function change(e: SatrainEditor, kind: Kind, line: number, at: number): void {
  const start = linesOf(e)[line]?.at ?? 1;
  const { commands } = e.tiptap;
  commands.setTextSelection(start + (kind === "join" ? 0 : at));
  const { state, view } = e.tiptap;
  if (kind === "enter") commands.keyboardShortcut("Enter");
  else if (kind === "join") commands.keyboardShortcut("Backspace");
  else if (kind === "type") view.dispatch(state.tr.insertText("0", state.selection.from));
  else if (kind === "heading") e.commands.setHeading({ level: 2 });
  else if (kind === "move") e.commands.moveBlockUp();
  else e.commands.undo();
}
function format(e: SatrainEditor, from: number, to: number, on: boolean): void {
  const bold = e.tiptap.schema.marks["bold"];
  if (!bold) throw new Error("no bold");
  const { tr } = e.tiptap.state;
  e.tiptap.view.dispatch(on ? tr.addMark(from, to, bold.create()) : tr.removeMark(from, to, bold));
}

type Step =
  | readonly [who: number, kind: Kind, line: number, at: number]
  | readonly [who: number, kind: "bold" | "plain", line: number, at: number, to: number];
const play = async (steps: readonly Step[]): Promise<readonly string[]> => {
  const all = await open();
  for (const [who, kind, line, at, to] of steps) {
    const e = all[who];
    if (!e) throw new Error("nobody");
    const start = linesOf(e)[line]?.at ?? 1;
    if (kind === "bold" || kind === "plain")
      format(e, start + at, start + (to ?? at), kind === "bold");
    else change(e, kind, line, at);
  }
  await settle();
  return all.map(look);
};
const [ADA, BOB, CLEO] = [0, 1, 2];

describe("EC-SYN-98 · what somebody makes bold stays so, whatever others do with the line (Yjs)", () => {
  const cases: readonly (readonly [string, readonly Step[], string])[] = [
    [
      "somebody breaks the line in front of it",
      [
        [ADA, "bold", 1, 1, 4],
        [BOB, "enter", 1, 1],
      ],
      "abcdefgh|i|[jkl]mnop|qrstuvwx",
    ],
    [
      "one moves and another breaks the line",
      [
        [ADA, "bold", 2, 4, 8],
        [BOB, "move", 2, 0],
        [CLEO, "enter", 2, 2],
      ],
      "abcdefgh|qr|st[uvwx]|ijklmnop",
    ],
    [
      "a line that is joined behind it does not get it",
      [
        [ADA, "bold", 1, 3, 8],
        [BOB, "join", 2, 0],
        [CLEO, "join", 1, 0],
      ],
      "abcdefghijk[lmnop]qrstuvwx",
    ],
    [
      "the last word of whoever gave it counts",
      [
        [ADA, "bold", 1, 1, 7],
        [ADA, "plain", 1, 3, 5],
        [BOB, "enter", 1, 2],
      ],
      "abcdefgh|i[j]|[k]lm[no]p|qrstuvwx",
    ],
  ];
  for (const [name, steps, result] of cases)
    it(name, { timeout: 20_000 }, async () => {
      const pages = await play(steps);
      expect(new Set(pages).size).toBe(1);
      // (Who comes first where two people wrote goes by the numbers of the authors, which are drawn anew.)
      expect((pages[0] ?? "").split("|").sort()).toEqual(result.split("|").sort());
    });

  it("two people, each with one change of any kind", { timeout: 1_200_000 }, async () => {
    await hunt("look-yjs", RUNS, async ({ seed }) => {
      const random = seededRandom(seed);
      const int = (n: number): number => Math.floor(random() * n);
      const [ada, bob] = await open();
      if (!ada || !bob) throw new Error("nobody");
      const line = int(LINES.length);
      const from = int(8);
      const to = from + 1 + int(8 - from);
      const words = (LINES[line] ?? "").slice(from, to);
      const [kind, where, at] = [KINDS[int(KINDS.length)] ?? "enter", int(LINES.length), int(9)];
      const give = (): void => {
        const start = linesOf(ada)[line]?.at ?? 1;
        format(ada, start + from, start + to, true);
      };
      const acts = [give, () => change(bob, kind, where, at)];
      for (const act of int(2) > 0 ? acts : acts.reverse()) act();
      await settle();
      const [page = "", ...pages] = people.map(({ editor }) => look(editor));
      const problems: string[] = [];
      if (pages.some((one) => one !== page)) problems.push(`not one page: ${pages.join(" / ")}`);
      if (sorted(page) !== ALL) problems.push("not every letter once");
      if (boldOf(page) !== sorted(words)) problems.push(`bold is not ${words}`);
      none(problems, `bob ${kind} ${where}:${at}\n= ${page}`);
      await w?.end();
    });
  });
});

describe("EC-SYN-99 · three people join, break and move the same three lines at once (Yjs)", () => {
  it("each of two lines is joined into the other one: both stay", { timeout: 20_000 }, async () => {
    const pages = await play([
      [CLEO, "move", 1, 0],
      [CLEO, "join", 1, 0],
      [BOB, "join", 1, 0],
    ]);
    expect(new Set(pages).size).toBe(1);
    expect(sorted(pages[0] ?? "")).toBe(ALL);
  });

  it("every letter is there once, on one page", { timeout: 1_200_000 }, async () => {
    await hunt("join-yjs", RUNS, async ({ seed }) => {
      const random = seededRandom(seed);
      const int = (n: number): number => Math.floor(random() * n);
      const all = await open();
      const log: string[] = [];
      for (let round = 0; round < 3; round++) {
        for (let i = 0; i < 6; i++) {
          const who = int(3);
          const e = all[who];
          if (!e) continue;
          const line = int(linesOf(e).length);
          const at = int((linesOf(e)[line]?.size ?? 0) + 1);
          const kind = KINDS[int(KINDS.length)] ?? "enter";
          log.push(`${["ada", "bob", "cleo"][who]} ${kind} ${line}:${at} of ${look(e)}`);
          change(e, kind, line, at);
        }
        await settle();
        const [page = "", ...pages] = all.map(look);
        log.push(`= ${page}`);
        const problems: string[] = [];
        if (pages.some((one) => one !== page)) problems.push(`not one page: ${pages.join(" / ")}`);
        if (sorted(page) !== ALL) problems.push("not every letter once");
        none(problems, log.join("\n"));
      }
      await w?.end();
    });
  });
});
