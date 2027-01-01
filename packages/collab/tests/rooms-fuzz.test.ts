// @vitest-environment jsdom
import { build } from "@satrain/core";
import { seededRandom } from "@satrain/testing";
import { afterEach, describe, expect, it, vi } from "vitest";
import { flawOf, randomOp } from "../../core/tests/structure-ops.ts";
import { sleep } from "./helpers.ts";
import { memoryRooms, world } from "./rooms.ts";

const RUNS = Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 0) || 6;
let w: ReturnType<typeof world>;
afterEach(() => w?.end());
const content = build.doc(
  build.h(1, build.text("Plan")),
  build.p(build.text("first words")),
  build.tasks([false, build.p(build.text("a"))], [true, build.p(build.text("b"))]),
  build.p(build.text("last words")),
);

describe("EC-SYN-43 · several people do everything at once", () => {
  for (const people of [2, 5])
    it(`${people} people, all kinds of changes, a bad line, a crash of the server: one document`, async () => {
      for (let run = 0; run < RUNS; run++) {
        const seed = Math.floor(Math.random() * 2 ** 31);
        const rand = seededRandom(seed);
        const errors: unknown[] = [];
        w = world({
          store: memoryRooms(),
          lag: () => Math.floor(rand() * 6),
          onError: (e) => errors.push(e),
        });
        const names = Array.from({ length: people }, (_, i) => `p${i}`);
        const all = names.map((name) => w.join(name, { content }));
        await vi.waitFor(
          () => {
            for (const { editor } of all) expect(editor.getText()).toContain("last words");
          },
          { timeout: 5000 },
        );
        const log: string[] = [];
        for (let i = 0; i < 25 * people; i++) {
          const who = Math.floor(rand() * people);
          const editor = all[who]?.editor;
          if (!editor) continue;
          log.push(`${who}:${randomOp(editor, rand)}`);
          if (rand() < 0.3) await sleep(Math.floor(rand() * 8));
          if (rand() < 0.04) w.cut(names[who] ?? "");
          if (rand() < 0.1) for (const n of names) w.back(n);
          if (rand() < 0.01) w.crash();
        }
        for (const n of names) w.back(n);
        const about = `seed ${seed}, ${people} people\n${log.slice(-40).join(" ")}`;
        const state = (): string[] => all.map(({ editor }) => JSON.stringify(editor.getJSON()));
        await vi.waitFor(
          async () => {
            await Promise.all(all.map(({ sync }) => sync.flush()));
            expect(new Set(state()).size, about).toBe(1);
            for (const { editor } of all) expect(flawOf(editor), about).toBeNull();
          },
          { timeout: 8000, interval: 60 },
        );
        // What people see is what is stored: someone who opens it now sees the same.
        const late = w.join("late");
        await vi.waitFor(() =>
          expect(JSON.stringify(late.editor.getJSON()), about).toBe(state()[0]),
        );
        expect(errors, about).toEqual([]);
        await w.end();
      }
    }, 120_000);
});
