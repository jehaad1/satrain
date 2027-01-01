// @vitest-environment jsdom
import { seededRandom } from "@satrain/testing";
import { describe, expect, it } from "vitest";
import { build } from "../src/index.ts";
import { flawOf, randomOp } from "./structure-ops.ts";
import { pass, room } from "./sync-room.ts";

const content = build.doc(
  build.h(1, build.text("Plan")),
  build.p(build.text("first words")),
  {
    type: "table",
    content: [
      ["a", "b"],
      ["c", "d"],
    ].map((row) => ({
      type: "tableRow",
      content: row.map((t) => ({ type: "tableCell", content: [build.p(build.text(t))] })),
    })),
  },
  build.p(build.text("last words")),
);

describe("EC-SYN-43 · several people do everything at once (OT)", () => {
  for (let seed = 1; seed <= (Number(process.env["SATRAIN_FUZZ_SEEDS"] ?? 0) || 20); seed++)
    it(`seed ${seed}: all kinds of changes on a bad network: one document, valid, ids once`, async () => {
      const rand = seededRandom(seed * 4099);
      const n = 2 + Math.floor(rand() * 3);
      const { editors, down, settle } = await room(content, n, () => Math.floor(rand() * 4));
      const log: string[] = [];
      for (let step = 0; step < 40; step++) {
        const who = Math.floor(rand() * n);
        const editor = editors[who];
        if (!editor) continue;
        if (rand() < 0.1) down.add(who);
        if (rand() < 0.2) down.clear();
        log.push(`${who}:${randomOp(editor, rand)}`);
        await pass(Math.floor(rand() * 6));
      }
      down.clear();
      await settle();
      await pass(4000); // repairs wait for their turn
      await settle();
      const about = log.join(" ");
      for (const e of editors) {
        expect(JSON.stringify(e.getJSON()), about).toBe(JSON.stringify(editors[0]?.getJSON()));
        expect(flawOf(e), about).toBeNull();
      }
    }, 20_000);
});
