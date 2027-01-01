import { expect, it, vi } from "vitest";
import { build, createJournal, type JSONObject, memoryKeyValue } from "../src/index.ts";

const LOG = "../src/journal/delta-log.ts";
const page = (last: string): JSONObject => ({
  type: "doc",
  attrs: { schemaVersion: 1 },
  content: Array.from({ length: 12 }, (_, i) => ({
    ...build.p(build.text(i === 11 ? last : `line ${i}`)),
    attrs: { id: `b${i}` },
  })),
});

it("EC-STO-16 the code for large pages does not arrive (no line): the newest words are kept, and win later", async () => {
  const store = memoryKeyValue();
  const open = () => createJournal({ store, docId: "d", delta: { minBlocks: 10 } });
  const before = open();
  await before.write(page("one"));
  await before.write(page("two"));

  vi.resetModules();
  vi.doMock(LOG, () => {
    throw new Error("no line");
  });
  const alone = await import("../src/journal/journal.ts");
  const offline = alone.createJournal({ store, docId: "d", delta: { minBlocks: 10 } });
  expect(await offline.write(page("three"))).toMatchObject({ ok: true });
  expect((await offline.latest())?.json).toEqual(page("three"));
  vi.doUnmock(LOG);

  expect((await open().latest())?.json).toEqual(page("three"));
});
