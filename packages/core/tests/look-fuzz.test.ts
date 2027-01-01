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
import { createLetterIds } from "../src/sync/letter-ids.ts";
import { hunt, none } from "./hunt.ts";
import { FOUND } from "./look-cases.ts";

/** Three people on one page, and each does something before they see it of the others. Every letter is there once. */
const RUNS = Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 0) || 40;
const LINES = ["abcdefgh", "ijklmnop", "qrstuvwx"];
const { doc, p, text } = build;
const engine = createContentEngine({ preset: "blocks" });
const open: SatrainEditor[] = [];
const close = (): void => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
};
beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  close();
  vi.useRealTimers();
});

async function people(): Promise<readonly [SatrainEditor, SatrainEditor, SatrainEditor]> {
  const page = engine.load(doc(...LINES.map((line) => p(text(line))))).json;
  const authority = createMemoryAuthority(engine.compiled.schema, page);
  const join = async (name: string): Promise<SatrainEditor> => {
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
  };
  const all = [await join("ada"), await join("bob"), await join("cleo")] as const;
  await settle();
  return all;
}
const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(300);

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
const boldOf = (page: string): string =>
  (page.match(/\[[^\]]*\]/g) ?? []).join("").replace(/[^a-z]/g, "");
const sorted = (letters: string): string => [...letters].sort().join("");

function format(e: SatrainEditor, from: number, to: number, on: boolean): void {
  const bold = e.tiptap.schema.marks["bold"];
  if (!bold) throw new Error("no bold");
  const { tr } = e.tiptap.state;
  e.tiptap.view.dispatch(on ? tr.addMark(from, to, bold.create()) : tr.removeMark(from, to, bold));
}
const KINDS = ["enter", "enter", "join", "type", "heading", "move", "move", "undo"] as const;
function change(e: SatrainEditor, kind: (typeof KINDS)[number], line: number, at: number): void {
  const start = linesOf(e)[line]?.at ?? 1;
  const { commands, state, view } = e.tiptap;
  commands.setTextSelection(start + (kind === "join" ? 0 : at));
  if (kind === "enter") commands.keyboardShortcut("Enter");
  else if (kind === "join") commands.keyboardShortcut("Backspace");
  else if (kind === "type") view.dispatch(state.tr.insertText("0", start + at));
  else if (kind === "heading") e.commands.setHeading({ level: 2 });
  else if (kind === "move") e.commands.moveBlockUp();
  else e.commands.undo();
}
type Step = readonly [
  who: number,
  kind: (typeof KINDS)[number] | "bold",
  line: number,
  at: number,
  to?: number,
];

describe("EC-SYN-97 · what somebody makes bold stays so, whatever others do with the line (steps)", () => {
  const cases: readonly (readonly [string, readonly Step[], string])[] = [
    [
      "one moves and breaks the line, one makes it bold",
      [
        [0, "bold", 2, 4, 8],
        [1, "move", 2, 0],
        [2, "enter", 2, 2],
      ],
      "abcdefgh|qr|st[uvwx]|ijklmnop",
    ],
    [
      "a line that comes to stand between the two halves does not get bold",
      [
        [0, "bold", 0, 5, 8],
        [2, "enter", 0, 6],
        [2, "move", 2, 0],
      ],
      "abcde[f]|ijklmnop|[gh]|qrstuvwx",
    ],
    [
      "two break one line, and one of them moved it: its end is there once",
      [
        [1, "enter", 2, 5],
        [2, "move", 2, 0],
        [2, "enter", 1, 6],
      ],
      "abcdefgh|qrstuv|wx|ijklmnop",
    ],
  ];
  for (const [name, steps, result] of cases)
    it(name, async () => {
      const all = await people();
      for (const [who, kind, line, at, to] of steps) {
        const e = all[who];
        if (!e) continue;
        const start = linesOf(e)[line]?.at ?? 1;
        if (kind === "bold") format(e, start + at, start + (to ?? at), true);
        else change(e, kind, line, at);
      }
      await settle();
      expect(all.map(look)).toEqual([result, result, result]);
    });

  it.each(FOUND)("EC-SYN-109 %s", async (rounds, result) => {
    const all = await people();
    for (const round of rounds.split(" | ")) {
      for (const one of round.split("; ")) {
        const [name = "", kind = "", place = ""] = one.split(" ");
        const [line = 0, at = 0, to = 0] = place.split(/[:-]/).map(Number);
        const e = all[["ada", "bob", "cleo"].indexOf(name)];
        if (!e) throw new Error(name);
        const full = linesOf(e).filter(({ size }) => size > 0)[line];
        if (kind !== "bold" && kind !== "plain")
          change(e, KINDS.find((known) => known === kind) ?? "undo", line, at);
        else if (full) format(e, full.at + at, full.at + Math.min(to, full.size), kind === "bold");
      }
      await settle();
    }
    expect(all.map(look)).toEqual([result, result, result]);
  });

  it("whatever they do", { timeout: 600_000 }, async () => {
    await hunt("look", RUNS, async ({ seed }) => {
      const random = seededRandom(seed);
      const int = (n: number): number => Math.floor(random() * n);
      const all = await people();
      const [ada, ...others] = all;
      const log: string[] = [];
      let bold = "";
      for (let round = 0; round < 4; round++) {
        const acts = [
          () => {
            const line = linesOf(ada).filter(({ size }) => size > 0)[int(3)];
            if (!line) return;
            const from = int(line.size);
            const to = from + 1 + int(line.size - from);
            const on = int(3) > 0;
            const words = line.words.slice(from, to).replace(/[^a-z]/g, "");
            bold = [...bold].filter((letter) => !words.includes(letter)).join("");
            if (on) bold += words;
            log.push(`ada ${on ? "bold" : "plain"} ${words}`);
            format(ada, line.at + from, line.at + to, on);
          },
          ...others.map((e, who) => () => {
            const line = int(linesOf(e).length);
            const at = int((linesOf(e)[line]?.size ?? 0) + 1);
            const kind = KINDS[int(KINDS.length)] ?? "enter";
            log.push(`${who === 0 ? "bob" : "cleo"} ${kind} ${line}:${at} of ${look(e)}`);
            change(e, kind, line, at);
          }),
        ];
        const first = int(3);
        for (const i of [first, (first + 1) % 3, (first + 2) % 3])
          for (let n = 0; n <= int(2); n++) acts[i]?.();
        await settle();
        const [page = "", ...pages] = all.map(look);
        log.push(`= ${page}`);
        const problems: string[] = [];
        if (pages.some((one) => one !== page)) problems.push(`not one page: ${pages.join(" / ")}`);
        if (sorted(page.replace(/[^a-z]/g, "")) !== LINES.join("")) problems.push("letters");
        else if (sorted(boldOf(page)) !== sorted(bold))
          problems.push(`bold is not ${sorted(bold)}`);
        none(problems, log.join("\n"));
      }
      close();
    });
  });
});

it("numbers far below zero stay exact when they are renamed twice", () => {
  const ids = createLetterIds();
  const numbers = Array.from({ length: 8 }, () => ids.fresh());
  const [a = 0, b = 0, c = 0, d = 0] = numbers.slice(2, 6);
  ids.rename(c, a);
  ids.rename(d, b);
  expect([ids.now(c), ids.now(d)]).toEqual([a, b]);
});
