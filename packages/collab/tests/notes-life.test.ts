// @vitest-environment jsdom
import { appendFileSync } from "node:fs";
import { build } from "@satrain/core";
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { type Client, client, seededRandom } from "./helpers.ts";
import {
  allLeave,
  atOnce,
  caret,
  enter,
  idOf,
  joins,
  lines,
  p,
  settled,
  type,
} from "./together.ts";

afterEach(allLeave);

const notesOf = ({ doc }: Client): Y.Map<unknown> => doc.getMap("satrain-meta");
/** From now on this one writes no notes about letters, as a version from before them. */
function isOlder(c: Client): void {
  const meta = notesOf(c);
  const set = meta.set.bind(meta);
  meta.set = (key, value) => (key.startsWith("cut:") ? value : set(key, value));
}
const countOf = (c: Client): number =>
  [...notesOf(c).keys()].filter((key) => key.startsWith("cut:")).length;

describe("EC-UND-23 · an older version is in the room", () => {
  const nobody = (): void => undefined;
  const once = (now: readonly string[], ...words: readonly string[]): void => {
    for (const word of words) expect(now.join("|").split(word), word).toHaveLength(2);
  };

  it("it moves and splits lines I wrote in, and I undo: the words of both are there once", async () => {
    const [ada, old] = await atOnce(["alpha", "beta gamma", "delta"], nobody, nobody);
    if (!ada || !old) throw new Error("two editors");
    isOlder(old);
    caret(ada, "beta", 4);
    type(ada, "ADA");
    await settled([ada, old], (now) => once(now, "betaADA gamma"));
    old.editor.blocks.move(idOf(old, "betaADA gamma"), { after: idOf(old, "delta") });
    await settled([ada, old], () => undefined);
    enter("gamma", "OLD")(old);
    await settled([ada, old], (now) => once(now, "alpha", "beta", "OLDgamma", "delta"));
    ada.editor.commands.undo();
    await settled([ada, old], (now) => once(now, "alpha", "beta", "OLDgamma", "delta"));
    ada.editor.commands.redo();
    await settled([ada, old], (now) => once(now, "alpha", "beta", "OLDgamma", "delta"));
  });

  it("I move and split lines it writes in, and it undoes: the words of both are there once", async () => {
    const [ada, old] = await atOnce(["alpha", "beta gamma", "delta"], nobody, nobody);
    if (!ada || !old) throw new Error("two editors");
    isOlder(old);
    caret(old, "beta", 4);
    type(old, "OLD");
    await settled([ada, old], (now) => once(now, "betaOLD gamma"));
    ada.editor.blocks.move(idOf(ada, "betaOLD gamma"), { before: idOf(ada, "alpha") });
    enter("gamma", "ADA")(ada);
    await settled([ada, old], (now) => once(now, "alpha", "beta", "ADAgamma", "delta"));
    old.editor.commands.undo();
    await settled([ada, old], (now) => once(now, "alpha", "beta", "ADAgamma", "delta"));
    ada.editor.commands.undo();
    ada.editor.commands.undo();
    await settled([ada, old], (now) => once(now, "alpha", "beta", "gamma", "delta"));
  });
});

/** `SATRAIN_CHANGES` makes the life longer, and `SATRAIN_SIZES` is a file for what was measured. */
const CHANGES = Number(process.env["SATRAIN_CHANGES"] ?? 0) || 1_000;

describe("EC-UND-23 · the notes of a page with a long life", () => {
  /** Mostly writing, with many moves, breaks, joins and undos. */
  const life = (writesNotes: boolean) => {
    const c = client({
      seed: {
        creator: true,
        content: () =>
          build.doc(...Array.from({ length: 40 }, (_, i) => p(`line ${i} of the first page`))),
      },
    });
    joins(c);
    if (!writesNotes) isOlder(c);
    const rand = seededRandom(20_261_227);
    const { editor } = c;
    let most = 0;
    for (let i = 0; i < CHANGES; i++) {
      const blocks = editor.blocks.list();
      const [one, other] = [0, 1].map(() => blocks[Math.floor(rand() * blocks.length)]);
      const r = rand();
      if (!one || !other) continue;
      if (r < 0.2 && one.id !== other.id) editor.blocks.move(one.id, { before: other.id });
      else if (r < 0.75) {
        caret(c, one.text, Math.floor(rand() * (one.text.length + 1)));
        type(c, "a");
      } else if (r < 0.85) {
        caret(c, one.text, Math.floor(rand() * (one.text.length + 1)));
        editor.tiptap.commands.splitBlock();
      } else if (r < 0.95) {
        caret(c, one.text);
        editor.tiptap.commands.joinBackward();
      } else editor.commands.undo();
      most = Math.max(most, countOf(c));
    }
    const stored = Y.encodeStateAsUpdate(c.doc);
    const times = Array.from({ length: 5 }, () => {
      const since = performance.now();
      const late = client();
      joins(late);
      Y.applyUpdate(late.doc, stored, "remote");
      expect(lines(late)).toEqual(lines(c));
      return performance.now() - since;
    }).sort((a, b) => a - b);
    return { bytes: stored.length, notes: countOf(c), most, open: times[2] ?? 0, page: lines(c) };
  };

  it("never more than a thousand, and they change nothing on the page", {
    timeout: Math.max(300_000, CHANGES * 100),
  }, () => {
    const [notes, none] = [life(true), life(false)];
    const file = process.env["SATRAIN_SIZES"];
    if (file)
      for (const [name, { page, ...one }] of Object.entries({ notes, none }))
        appendFileSync(
          file,
          `${JSON.stringify({ name, changes: CHANGES, lines: page.length, ...one })}\n`,
        );
    expect(notes.page).toEqual(none.page);
    expect(none.notes).toBe(0);
    expect(notes.notes).toBeGreaterThan(0);
    expect(notes.most).toBeLessThanOrEqual(1_000);
    // They cost little to load: all of them were compared with one another before, 36 times as slow at 1,000 changes.
    expect(notes.open).toBeLessThan(none.open * 10 + 50);
    expect(notes.bytes - none.bytes).toBeLessThan(100_000);
  });
});
