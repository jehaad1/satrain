import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { type Copy, copiesOf, isSame, noteOf, overlapping } from "../src/words/notes.ts";
import { createTwins } from "../src/words/twins.ts";
import { seededRandom } from "./helpers.ts";

const rand = seededRandom(Math.floor(Math.random() * 2 ** 31));
const upTo = (n: number): number => Math.floor(rand() * n);

/** Every letter by itself: the one there now, and the one it was. */
const lettersOf = (copies: readonly Copy[]): readonly string[] =>
  copies.flatMap(({ client, clock, length, of }) =>
    Array.from({ length }, (_, i) => `${client}-${clock + i} ${of.client}-${of.clock + i}`),
  );

describe("EC-UND-23 · notes about letters that were written again", () => {
  it("say what was written in them, whoever wrote the letters and wherever they stood", () => {
    for (let run = 0; run < 300; run++) {
      const authors = [7, 4_294_967_295, 3_000_000_000];
      const again: { id: { client: number; clock: number }; of: Copy["of"] }[] = [];
      let clock = upTo(100);
      while (again.length < 40) {
        const of = { client: authors[upTo(3)] ?? 7, clock: upTo(100_000) };
        if (rand() < 0.3) clock += 1 + upTo(5);
        for (let i = 0; i <= upTo(4); i++)
          again.push({ id: { client: 7, clock: clock++ }, of: { ...of, clock: of.clock + i } });
      }
      const note = noteOf(7, again);
      expect(note.length % 4).toBe(0);
      expect(lettersOf(copiesOf("cut:7-0", note) ?? [])).toEqual(
        again.map(({ id, of }) => `${id.client}-${id.clock} ${of.client}-${of.clock}`),
      );
    }
  });

  it("those with every number written out are read as well", () => {
    expect(copiesOf("cut:7-5", [5, 2, 7, 1, 7, 1, 9, 3])).toEqual([
      { client: 7, clock: 5, length: 2, of: { client: 7, clock: 1 } },
      { client: 7, clock: 7, length: 1, of: { client: 9, clock: 3 } },
    ]);
  });

  it("the ones that meet are found without comparing each with every other", () => {
    for (let run = 0; run < 300; run++) {
      const copies = Array.from({ length: 12 }, (_, i) => ({
        client: 1,
        clock: i * 100,
        length: 1 + upTo(12),
        of: { client: upTo(2), clock: upTo(80) },
      }));
      const meets = copies.filter((a) => copies.some((b) => a !== b && isSame(a, b)));
      const groups = overlapping(copies);
      expect(new Set(groups.flatMap((group) => group.copies))).toEqual(new Set(meets));
      // No letter is in two groups: who decides about one decides alone.
      for (const a of groups) for (const b of groups) if (a !== b) expect(isSame(a, b)).toBe(false);
    }
  });

  it("are few also when each is long, and the name of one that went is used again, which an undo is told", () => {
    const doc = new Y.Doc();
    const meta = doc.getMap("satrain-meta");
    const text = new Y.XmlText("m".repeat(9000));
    const line = new Y.XmlElement("paragraph");
    line.insert(0, [text]);
    doc.getXmlFragment("satrain").push([line]);
    const { client, clock } = text._start?.id ?? { client: 0, clock: 0 };
    const [mine, other] = [createTwins(doc, meta), createTwins(doc, meta)];
    doc.on("beforeObserverCalls", (tr: Y.Transaction) => void other.hear(tr));
    // Notes of a hundred letters, each of them from another place.
    const names = new Set<string>();
    for (let from = 0; from < 9000; from += 100) {
      doc.transact(() =>
        mine.say(
          Array.from({ length: 100 }, (_, i) => ({
            id: { client, clock: clock + from + i },
            of: { client: 7, clock: (from + i) * 2 },
          })),
        ),
      );
      for (const name of meta.keys()) names.add(name);
    }
    const all = [...meta.entries()].flatMap(([key, note]) => copiesOf(key, note) ?? []);
    expect(all.length).toBeLessThanOrEqual(8000);
    expect(names.size).toBeLessThan(90);
    // Whoever remembers a letter whose note went hears its name from now on, and no other letter is told.
    const known = new Set(all.map((copy) => copy.clock));
    const told = new Set(other.forgotten().map(({ id }) => id.clock));
    expect([...told].filter((at) => known.has(at))).toEqual([]);
    expect(told.size + known.size).toBe(9000);
  });
});

describe("EC-SYN-101 · several people bring the same word back at once", () => {
  it("notes about the word and about its halves agree which copy stays", () => {
    const doc = new Y.Doc();
    const meta = doc.getMap("satrain-meta");
    const twins = createTwins(doc, meta);
    doc.on("beforeObserverCalls", (tr: Y.Transaction) => void twins.hear(tr));
    // Three people brought one word back, and the third had written in the middle of it.
    const theirs = new Y.Doc();
    const line = new Y.XmlElement("paragraph");
    const text = new Y.XmlText("ijklmnopijklmnopijkl0mnop");
    line.insert(0, [text]);
    theirs.getXmlFragment("satrain").push([line]);
    const { client, clock } = text._start?.id ?? { client: 0, clock: 0 };
    const halves = [
      [0, 8, 0],
      [8, 8, 0],
      [16, 4, 0],
      [21, 4, 4],
    ] as const;
    for (const [at, length, from] of halves)
      theirs
        .getMap("satrain-meta")
        .set(`cut:${client}-${clock + at}`, [clock + at, length, 7, 100 + from]);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(theirs));
    expect(twins.brings()).toBe(true);
    doc.transact((tr) => twins.join(tr));
    expect(doc.getXmlFragment("satrain").toString()).toBe("<paragraph>ijkl0mnop</paragraph>");
  });
});
