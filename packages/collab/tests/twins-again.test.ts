// @vitest-environment jsdom
import { build } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { type Client, client, sleep } from "./helpers.ts";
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

const nobody = (): void => undefined;

/** Who comes first at a place goes by numbers that are drawn anew: each case is run some times, in both orders. */
const TIMES = Array.from({ length: 8 }, (_, i) => i);

describe("EC-SYN-74 · a line that is there twice is made one", () => {
  it.each(TIMES)(
    "no other line changes its place, also when it had these letters once (%i)",
    async () => {
      const all = await atOnce(["alpha beta", "gamma delta epsilon"], nobody, nobody);
      const [ada, bob] = all;
      if (!ada || !bob) throw new Error("two editors");
      // The first line is written again, with a note about all its letters. Then its end goes to the next line.
      ada.editor.blocks.move(idOf(ada, "alpha beta"), { after: idOf(ada, "gamma delta epsilon") });
      ada.editor.blocks.move(idOf(ada, "alpha beta"), { before: idOf(ada, "gamma delta epsilon") });
      enter("beta")(ada);
      caret(ada, "gamma");
      ada.editor.tiptap.commands.joinBackward();
      await settled(all, (now) => expect(now).toEqual(["alpha ", "betagamma delta epsilon"]));
      enter("etagamma")(ada);
      enter("tagamma")(bob);
      await settled(all, (now) =>
        expect(now).toEqual(["alpha ", "b", "e", "tagamma delta epsilon"]),
      );
    },
  );

  it.each(TIMES)(
    "what each wrote is still theirs: the caret is behind it, and an undo takes it (%i)",
    async (i) => {
      const work = [enter("two", "AA"), enter("three", "BB")];
      const all = await atOnce(["one two three"], ...(i % 2 === 0 ? work : work.reverse()));
      const [ada, bob] = i % 2 === 0 ? all : [...all].reverse();
      if (!ada || !bob) throw new Error("two editors");
      await settled(all, (now) => expect(now).toEqual(["one ", "AAtwo ", "BBthree"]));
      type(ada, "A");
      type(bob, "B");
      await settled(all, (now) => expect(now).toEqual(["one ", "AAAtwo ", "BBBthree"]));
      for (let step = 0; step < 6 && lines(ada).join("").includes("A"); step++)
        ada.editor.commands.undo();
      await settled(all, (now) => {
        expect(now.join("")).toBe("one two BBBthree");
        expect(now.at(-1)).toBe("BBBthree");
      });
      for (let step = 0; step < 6 && lines(bob).join("").includes("B"); step++)
        bob.editor.commands.undo();
      await settled(all, (now) => expect(now.join("")).toBe("one two three"));
    },
  );
});

describe("EC-SYN-75 · letters come in while a block that a merge broke is not repaired yet", () => {
  it("two people who write somewhere else at that moment do not write them again", async () => {
    const all = await atOnce(["alpha", "beta", "gamma"], nobody, nobody);
    const [ada, bob] = all;
    if (!ada || !bob) throw new Error("two editors");
    // Somebody took a toggle away while somebody else put a line into it: only its inside is left.
    const cem = new Y.Doc();
    Y.applyUpdate(cem, Y.encodeStateAsUpdate(ada.doc));
    const page = cem.getXmlFragment("satrain");
    const send = (): void => {
      for (const { doc } of all) Y.applyUpdate(doc, Y.encodeStateAsUpdate(cem), "remote");
    };
    const inside = new Y.XmlElement("toggleContent");
    const lines = ["left", "over"].map((words, i) => {
      const line = new Y.XmlElement("paragraph");
      line.setAttribute("id", `LEFTOVERLIN${i}`);
      line.insert(0, [new Y.XmlText(words)]);
      return line;
    });
    inside.insert(0, lines);
    page.insert(1, [inside]);
    send();
    const alpha = page.get(0);
    const text = alpha instanceof Y.XmlElement ? alpha.get(0) : null;
    if (!(text instanceof Y.XmlText)) throw new Error("no line");
    text.insert(5, "CEM");
    send();
    caret(ada, "beta", 4);
    type(ada, "A");
    caret(bob, "gamma", 5);
    type(bob, "B");
    await settled(all, (now) =>
      expect(now).toEqual(["alphaCEM", "left", "over", "betaA", "gammaB"]),
    );
  });
});

describe("EC-SYN-76 · two begin to write in one empty line, so it has two texts for a moment", () => {
  /** Ada's text stands first and Bob's second: Bob is the one who moves his into hers. Cem only looks on at first. */
  const begun = () => {
    const first = client({ seed: { creator: true, content: () => build.doc(p(""), p("end")) } });
    joins(first);
    const all = [10, 20, 30].map((clientID): Client => {
      const doc = new Y.Doc();
      doc.clientID = clientID;
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(first.doc), "remote");
      return client({ doc });
    });
    joins(...all);
    const [ada, bob, cem] = all;
    if (!ada || !bob || !cem) throw new Error("three editors");
    const write = (one: Client, words: string): Uint8Array => {
      one.editor.selection.set(1);
      type(one, words);
      return Y.encodeStateAsUpdate(one.doc);
    };
    const get = (one: Client, ...updates: readonly Uint8Array[]): void => {
      for (const update of updates) Y.applyUpdate(one.doc, update, "remote");
    };
    const end = async (line: string): Promise<void> => {
      for (let i = 0; i < 3; i++) {
        const now = all.map(({ doc }) => Y.encodeStateAsUpdate(doc));
        for (const one of all) get(one, Y.mergeUpdates(now));
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
      await settled(all, (now) => expect(now).toEqual([line, "end"]));
    };
    return { ada, bob, cem, write, get, end };
  };

  it("one undoes theirs while the other moves his letters into it: his letters stay", async () => {
    const { ada, bob, write, get, end } = begun();
    const [hers, his] = [write(ada, "AA"), write(bob, "B")];
    get(ada, his);
    expect(lines(ada)).toEqual(["AAB", "end"]);
    ada.editor.commands.undo();
    expect(lines(ada)).toEqual(["B", "end"]);
    get(bob, hers);
    type(bob, "b");
    await end("Bb");
  });

  it("a third one writes in the text that is moved: the letter goes along", async () => {
    const { ada, bob, cem, write, get, end } = begun();
    const [hers, his] = [write(ada, "AA"), write(bob, "BB")];
    get(cem, hers, his);
    cem.editor.selection.set(4);
    type(cem, "C");
    expect(lines(cem)).toEqual(["AABCB", "end"]);
    get(bob, hers);
    await end("AABCB");
  });

  it("one writes on in her text while the other is cut off and writes on in his: every letter stays", async () => {
    const { ada, bob, write, get, end } = begun();
    write(ada, "A");
    get(ada, write(bob, "B"));
    ada.editor.selection.set(2);
    type(ada, "a");
    type(bob, "b");
    await end("AaBb");
  });

  it("what somebody takes out of such a line on purpose does not come back", async () => {
    const { ada, bob, write, get, end } = begun();
    write(ada, "AA");
    get(ada, write(bob, "BB"));
    ada.editor.selection.set(1, 5);
    ada.editor.tiptap.commands.deleteSelection();
    await end("");
  });
});

describe("EC-SYN-107 · two copies of some words, and two people each take away another one", () => {
  it.each(TIMES)("the words come back where the first one took them (%i)", async () => {
    const seed = { creator: true, content: () => build.doc(p("one"), p("last words")) };
    const people = [client({ seed }), client(), client()];
    joins(...people);
    const [ada, bob, cem] = people;
    if (!ada || !bob || !cem) throw new Error("three editors");
    for (const { doc } of [bob, cem]) Y.applyUpdate(doc, Y.encodeStateAsUpdate(ada.doc), "remote");
    // What each of them wrote and did not send yet: a message goes when this test says so.
    const said = new Map<Client, Uint8Array[]>();
    for (const one of people)
      one.doc.on("update", (update: Uint8Array, origin: unknown) => {
        if (origin !== "remote") said.set(one, [...(said.get(one) ?? []), update]);
      });
    const tell = async (from: Client, ...to: readonly Client[]): Promise<void> => {
      await sleep(5);
      const news = said.get(from) ?? [];
      said.delete(from);
      for (const { doc } of to) for (const update of news) Y.applyUpdate(doc, update, "remote");
      await sleep(5);
    };
    enter("last")(bob);
    await tell(bob, cem);
    caret(ada, "last");
    ada.editor.commands.toggleTaskList();
    bob.editor.commands.undo();
    // Bob has his words in the list. Cem sees them there and behind the Enter, and takes away those in the list.
    await tell(ada, bob, cem);
    await vi.waitFor(() =>
      expect(lines(cem).filter((line) => line === "last words")).toHaveLength(1),
    );
    await tell(cem, ada, bob);
    // Only now his undo comes, which takes away the others.
    await tell(bob, ada, cem);
    for (let i = 0; i < 4; i++)
      for (const one of people) await tell(one, ...people.filter((other) => other !== one));
    await settled(people, (now) => expect(now.join("|")).toBe("one|last words"));
  });
});
