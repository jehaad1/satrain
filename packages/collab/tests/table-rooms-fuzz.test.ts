// @vitest-environment jsdom
import { build, type SatrainEditor } from "@satrain/core";
import { seededRandom } from "@satrain/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { flawOf, OPS } from "../../core/tests/structure-ops.ts";
import { sleep } from "./helpers.ts";
import { memoryRooms, world } from "./rooms.ts";

const RUNS = Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 0) || 8;
let w: ReturnType<typeof world>;
afterEach(() => w?.end());

const row = (...words: readonly string[]) => ({
  type: "tableRow",
  content: words.map((word) => ({ type: "tableCell", content: [build.p(build.text(word))] })),
});
const content = build.doc(
  build.p(build.text("top")),
  { type: "table", content: [row("a", "b", "c"), row("d", "e", "f"), row("g", "h", "i")] },
  build.p(build.text("last words")),
);
const PEOPLE = 5;
const CHANGES = 125;
/** Everything one does to a table. Columns twice: what grew without an end was always the width. */
const NAMES =
  "row column column dropRow dropColumn moveRow header mergeCells splitCell type undo redo".split(
    " ",
  );
/** Three columns and about twenty new ones. Before its repair was right, a table had hundreds, or never came to an end. */
const MOST = 80;

const widest = (editor: SatrainEditor): number => {
  let most = 0;
  editor.tiptap.state.doc.descendants((node) => {
    if (node.type.name === "tableRow") most = Math.max(most, node.childCount);
    return true;
  });
  return most;
};

describe("EC-SYN-90 · five people change one table at the same moment", () => {
  it("one page for all, soon, with a table that does not grow by itself", async () => {
    for (let run = 0; run < RUNS; run++) {
      const seed = Math.floor(Math.random() * 2 ** 31);
      const rand = seededRandom(seed);
      const errors: unknown[] = [];
      w = world({
        store: memoryRooms(),
        lag: () => Math.floor(rand() * 6),
        onError: (e) => errors.push(e),
      });
      const names = Array.from({ length: PEOPLE }, (_, i) => `p${i}`);
      const all = names.map((name) => w.join(name, { content }));
      await vi.waitFor(
        () => {
          for (const { editor } of all) expect(editor.getText()).toContain("last words");
        },
        { timeout: 5000 },
      );
      const log: string[] = [];
      const about = (): string => `seed ${seed}\n${log.join(" ")}`;
      for (let i = 0; i < CHANGES; i++) {
        const who = Math.floor(rand() * PEOPLE);
        const editor = all[who]?.editor;
        const name = NAMES[Math.floor(rand() * NAMES.length)] ?? "type";
        if (!editor) continue;
        log.push(`${who}:${name}`);
        OPS[name]?.(editor, rand);
        // (Looked at on the way: a page that grows without an end takes the test with it.)
        expect(editor.tiptap.state.doc.content.size, about()).toBeLessThan(40_000);
        if (rand() < 0.3) await sleep(Math.floor(rand() * 8));
        if (rand() < 0.04) w.cut(names[who] ?? "");
        if (rand() < 0.1) for (const n of names) w.back(n);
      }
      for (const n of names) w.back(n);
      const state = (): string[] => all.map(({ editor }) => JSON.stringify(editor.getJSON()));
      await vi.waitFor(
        async () => {
          await Promise.all(all.map(({ sync }) => sync.flush()));
          expect(new Set(state()).size, about()).toBe(1);
          for (const { editor } of all) expect(flawOf(editor), about()).toBeNull();
        },
        { timeout: 12_000, interval: 60 },
      );
      for (const { editor } of all) expect(widest(editor), about()).toBeLessThan(MOST);
      expect(errors, about()).toEqual([]);
      await w.end();
    }
  }, 300_000);
});
