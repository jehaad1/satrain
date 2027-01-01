// @vitest-environment jsdom
import { build } from "@satrain/core";
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { createTwins } from "../src/words/twins.ts";
import { type Client, client } from "./helpers.ts";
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

describe("EC-SYN-60 · several people break or join one line at the same moment", () => {
  it("Enter at two places: every word is there once, and in order", async () => {
    const all = await atOnce(["one two three"], enter("two"), enter("three"));
    await settled(all, (now) => {
      expect(now).toHaveLength(3);
      expect(now.join("")).toBe("one two three");
    });
  });

  it.each(["one", "other"])(
    "what each writes behind the break follows the words before it (%s)",
    async (who) => {
      const work = [enter("two", "AA"), enter("three", "BB")];
      const all = await atOnce(["one two three"], ...(who === "one" ? work : work.reverse()));
      await settled(all, (now) => expect(now).toEqual(["one ", "AAtwo ", "BBthree"]));
    },
  );

  it("the same in a list, for three people", async () => {
    const list = (c: Client): void => {
      caret(c, "one");
      c.editor.commands.toggleBulletList();
    };
    const all = await atOnce(
      ["one two three four"],
      list,
      () => undefined,
      () => undefined,
    );
    await settled(all, (now) => expect(now).toContain("one two three four"));
    for (const [i, word] of ["four", "two", "three"].entries()) {
      const c = all[i] as Client;
      caret(c, word);
      c.editor.tiptap.commands.splitListItem("listItem");
    }
    await settled(all, (now) => expect(now).toEqual(["one ", "two ", "three ", "four"]));
  });

  it("Enter at the same place, and both write on: the end is there once", async () => {
    const all = await atOnce(["one two"], enter("two", "AA"), enter("two", "BB"));
    await settled(all, (now) => {
      expect(now).toHaveLength(3);
      expect([
        ["one ", "AA", "BBtwo"],
        ["one ", "BB", "AAtwo"],
      ]).toContainEqual(now);
    });
  });

  it("EC-SYN-73 two begin in one empty line, and one makes it bold while the other joins the two: every letter once", async () => {
    const numbered = (clientID: number): Client => {
      const doc = new Y.Doc();
      doc.clientID = clientID;
      return client({ doc });
    };
    // The text of the higher number stands second, and its author is the one who joins them.
    const [ada, bob] = [numbered(20), numbered(10)];
    joins(ada, bob);
    const send = (from: Client, to: Client): void =>
      Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc), "remote");
    const first = client({ seed: { creator: true, content: () => build.doc(p(""), p("end")) } });
    joins(first);
    for (const one of [ada, bob]) send(first, one);
    for (const [one, words] of [
      [ada, "A"],
      [bob, "BB"],
    ] as const) {
      one.editor.selection.set(1);
      type(one, words);
    }
    const typed = [ada, bob].map(({ doc }) => Y.encodeStateAsUpdate(doc));
    Y.applyUpdate(bob.doc, typed[0] as Uint8Array, "remote");
    bob.editor.selection.set(1, 4);
    bob.editor.commands.toggleBold();
    Y.applyUpdate(ada.doc, typed[1] as Uint8Array, "remote");
    for (const one of [ada, bob]) expect(lines(one)).toEqual(["BBA", "end"]);
    for (let i = 0; i < 3; i++) {
      send(ada, bob);
      send(bob, ada);
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    await settled([ada, bob], (now) => expect(now).toEqual(["BBA", "end"]));
  });

  it("three people, and an emoji stays whole", async () => {
    const all = await atOnce(["a 🌙 b 🌙 c"], enter("🌙"), enter("b"), enter("c"));
    await settled(all, (now) => expect(now.join("")).toBe("a 🌙 b 🌙 c"));
  });

  it.each(["at its beginning", "in the middle", "at its end"])(
    "EC-SYN-71 I write %s of a line that somebody joins with the one before it: my letters go along",
    async (where) => {
      const [at, now] = { "at its beginning": [0, "one Xtwo"], "in the middle": [1, "one tXwo"] }[
        where
      ] ?? [3, "one twoX"];
      const join = (c: Client): void => {
        caret(c, "two");
        c.editor.tiptap.commands.joinBackward();
      };
      const write = (c: Client): void => {
        caret(c, "two", at as number);
        type(c, "X");
      };
      for (const work of [
        [join, write],
        [write, join],
      ])
        await settled(await atOnce(["one ", "two"], ...work), (page) =>
          expect(page).toEqual([now]),
        );
    },
  );

  it("EC-SYN-71 I write in the line that somebody's undo of Enter takes away: my letters go along", async () => {
    const [ada, bob] = await atOnce(["one two"], enter("two"), () => undefined);
    if (!ada || !bob) throw new Error("two editors");
    await settled([ada, bob], (now) => expect(now).toEqual(["one ", "two"]));
    // (No time passes between the two: neither has heard of the other.)
    caret(bob, "two");
    type(bob, "XY");
    ada.editor.commands.undo();
    await settled([ada, bob], (now) => expect(now).toEqual(["one XYtwo"]));
  });

  it("both join the line with the one before it: its words are there once", async () => {
    const join = (c: Client): void => {
      caret(c, "two");
      c.editor.tiptap.commands.joinBackward();
    };
    const all = await atOnce(["one ", "two"], join, join);
    await settled(all, (now) => expect(now).toEqual(["one two"]));
  });

  it("a line I wrote in is moved and made a heading before I hear of it: my words are there once", async () => {
    const first = client({
      seed: { creator: true, content: () => build.doc(p("a longer line above"), p("two")) },
    });
    const [mine, theirs] = [client(), client()];
    joins(first, mine, theirs);
    const send = (from: Client, to: Client): void =>
      Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc, Y.encodeStateVector(to.doc)), "remote");
    for (const to of [mine, theirs]) send(first, to);
    caret(mine, "two");
    for (const letter of "one ")
      mine.editor.tiptap.view.dispatch(mine.editor.tiptap.state.tr.insertText(letter));
    send(mine, theirs);
    const [top, line] = theirs.editor.blocks.list().map((b) => b.id);
    if (!top || !line) throw new Error("two lines");
    theirs.editor.blocks.move(line, { before: top });
    caret(theirs, "two");
    theirs.editor.commands.setHeading({ level: 2 });
    send(theirs, mine);
    send(mine, theirs);
    await settled([mine, theirs], (now) => expect(now).toEqual(["one two", "a longer line above"]));
  });

  it("two people write the same words in a new line each: both stay", async () => {
    const write = (c: Client): void => {
      caret(c, "one", 3);
      c.editor.tiptap.commands.splitBlock();
      for (const letter of "ok")
        c.editor.tiptap.view.dispatch(c.editor.tiptap.state.tr.insertText(letter));
    };
    const all = await atOnce(["one"], write, write);
    await new Promise((done) => setTimeout(done, 1200));
    await settled(all, (now) => expect(now).toEqual(["one", "ok", "ok"]));
  });

  it("EC-UND-23 a page from before has no notes: an undo still takes my letters only", async () => {
    const [first, peer] = await atOnce(
      ["alpha", "beta", "gamma"],
      () => undefined,
      () => undefined,
    );
    if (!first || !peer) throw new Error("two editors");
    caret(first, "beta");
    type(first, "X");
    first.editor.blocks.move(idOf(first, "Xbeta"), { after: idOf(first, "gamma") });
    await settled([first, peer], (now) => expect(now).toEqual(["alpha", "gamma", "Xbeta"]));
    // Somebody with an older version compacted the page and kept only what they knew.
    const meta = peer.doc.getMap("satrain-meta");
    const notes = [...meta.keys()].filter((key) => key.startsWith("cut:"));
    expect(notes.length).toBeGreaterThan(0);
    for (const key of notes) meta.delete(key);
    caret(peer, "beta", 4);
    type(peer, "Y");
    await settled([first, peer], (now) => expect(now).toEqual(["alpha", "gamma", "XbetaY"]));
    first.editor.commands.undo();
    await settled([first, peer], (now) => expect(now).toEqual(["alpha", "XbetaY", "gamma"]));
    first.editor.commands.undo();
    await settled([first, peer], (now) => expect(now).toEqual(["alpha", "betaY", "gamma"]));
  });

  it("EC-UND-23 a full page drops its oldest notes, and an undo from before still knows its letters", async () => {
    const [ada, bob] = await atOnce(
      ["alpha", "beta", "gamma"],
      () => undefined,
      () => undefined,
    );
    if (!ada || !bob) throw new Error("two editors");
    caret(ada, "beta");
    type(ada, "X");
    await settled([ada, bob], (now) => expect(now).toEqual(["alpha", "Xbeta", "gamma"]));
    // The letters are written again, and a note says that they are the ones from before.
    ada.editor.blocks.move(idOf(ada, "Xbeta"), { after: idOf(ada, "gamma") });
    await settled([ada, bob], (now) => expect(now).toEqual(["alpha", "gamma", "Xbeta"]));
    const notesOf = (c: Client): readonly string[] =>
      [...c.doc.getMap("satrain-meta").keys()].filter((key) => key.startsWith("cut:"));
    const early = notesOf(bob);
    expect(early.length).toBeGreaterThan(0);

    // Somebody has moved many letters since, each with a note of its own, and all of them are on the page.
    const cem = new Y.Doc();
    Y.applyUpdate(cem, Y.encodeStateAsUpdate(bob.doc));
    const words = new Y.XmlText("m".repeat(1100));
    const line = new Y.XmlElement("paragraph");
    line.setAttribute("id", "MANYNOTESLIN");
    line.insert(0, [words]);
    cem.getXmlFragment("satrain").push([line]);
    const { client: who, clock } = words._start?.id ?? { client: 0, clock: 0 };
    cem.transact(() => {
      for (let i = 0; i < 1100; i++)
        cem.getMap("satrain-meta").set(`cut:${who}-${clock + i}`, [clock + i, 1, 7, i * 2]);
    });
    for (const { doc } of [ada, bob]) Y.applyUpdate(doc, Y.encodeStateAsUpdate(cem), "remote");

    // The next one who writes letters again clears up.
    bob.editor.blocks.move(idOf(bob, "gamma"), { before: idOf(bob, "alpha") });
    const page = async (...top: readonly string[]): Promise<void> =>
      settled([ada, bob], (now) => expect(now.slice(0, 3)).toEqual(top));
    await page("gamma", "alpha", "Xbeta");
    // Somebody who came just now, and never saw the notes, writes in the line.
    Y.applyUpdate(cem, Y.encodeStateAsUpdate(bob.doc));
    const texts = cem
      .getXmlFragment("satrain")
      .toArray()
      .flatMap((block) => (block instanceof Y.XmlElement ? block.toArray() : []));
    const beta = texts.find((text) => text.toString() === "Xbeta");
    if (!(beta instanceof Y.XmlText)) throw new Error("no line");
    beta.insert(5, "BOB");
    for (const { doc } of [ada, bob]) Y.applyUpdate(doc, Y.encodeStateAsUpdate(cem), "remote");
    await page("gamma", "alpha", "XbetaBOB");
    expect(notesOf(ada).length).toBeLessThanOrEqual(1000);
    for (const key of early) expect(notesOf(ada)).not.toContain(key);
    ada.editor.commands.undo();
    ada.editor.commands.undo();
    await settled([ada, bob], (now) => {
      expect(now).toContain("betaBOB");
      expect(now.join("|")).not.toContain("X");
    });
    ada.editor.commands.redo();
    await settled([ada, bob], (now) => expect(now).toContain("XbetaBOB"));
  });

  it("EC-UND-23 a note that makes no sense does not stop the page", async () => {
    const [ada, bob] = await atOnce(
      ["alpha"],
      () => undefined,
      () => undefined,
    );
    if (!ada || !bob) throw new Error("two editors");
    const meta = bob.doc.getMap("satrain-meta");
    const who = ada.doc.clientID;
    meta.set(`cut:${who}-0`, [0, Number.MAX_SAFE_INTEGER, who, 0]);
    meta.set(`cut:${who}-1`, [1, 2, who, 2, 3, 1, who]);
    meta.set(`cut:${who}-2`, [-1, 1, who, -5]);
    meta.set("cut:nobody", ["a"]);
    caret(bob, "alpha", 5);
    type(bob, "!");
    await settled([ada, bob], (now) => expect(now).toEqual(["alpha!"]));
    for (const key of ["cut:nobody", `cut:${who}-0`, `cut:${who}-1`]) meta.delete(key);
    bob.editor.commands.undo();
    await settled([ada, bob], (now) => expect(now).toEqual(["alpha"]));
  });

  it("EC-UND-23 a note has numbers only, no words of the page, and there are never more than a thousand", async () => {
    const [ada, bob] = await atOnce(
      ["alpha", "beta gamma", "delta"],
      () => undefined,
      () => undefined,
    );
    if (!ada || !bob) throw new Error("two editors");
    for (let i = 0; i < 20; i++) {
      const [first, , last] = ada.editor.blocks.list().map((b) => b.id);
      if (first && last) ada.editor.blocks.move(first, { after: last });
      enter("a")(bob);
      type(ada, "x");
      await settled([ada, bob], () => undefined);
      ada.editor.commands.undo();
      bob.editor.commands.undo();
      await settled([ada, bob], () => undefined);
    }
    const meta = ada.doc.getMap("satrain-meta");
    const notes = [...meta.keys()].filter((key) => key.startsWith("cut:"));
    expect(notes.length).toBeGreaterThan(20);
    expect(notes.length).toBeLessThanOrEqual(1000);
    for (const key of notes) {
      expect(key).toMatch(/^cut:\d+-\d+$/);
      const note = meta.get(key);
      expect(Array.isArray(note) && note.length > 0 && note.length % 4 === 0, key).toBe(true);
      for (const one of note as unknown[]) expect(Number.isSafeInteger(one), key).toBe(true);
    }
  });

  it("EC-UND-23 a note that claims millions of letters costs nothing, and only letters that are there count", () => {
    const doc = new Y.Doc();
    const meta = doc.getMap("satrain-meta");
    const words = new Y.XmlText("abc");
    const line = new Y.XmlElement("paragraph");
    line.insert(0, [words]);
    doc.getXmlFragment("satrain").push([line]);
    const { client: who, clock } = words._start?.id ?? { client: 0, clock: 0 };
    const claims = Array.from({ length: 500 }, (_, i) => [i * 1_000_000, 1_000_000, 7, i]).flat();
    const same = Array.from({ length: 500 }, () => [0, 2 ** 32 - 1, 7, 0]).flat();
    meta.set(`cut:${who}-0`, claims);
    meta.set(`cut:${who}-1`, same);
    meta.set(`cut:${who}-2`, [Number.NaN, 1, 7, 0]);
    meta.set(`cut:${who}-3`, [0.5, 1, 7, 0]);
    meta.set(`cut:${who}-4`, [0, 2 ** 40, 7, 0]);
    const since = performance.now();
    const twins = createTwins(doc, meta);
    const heard = (key: string): void =>
      doc.transact(() => {
        meta.set(key, meta.get(key));
      }, "again");
    doc.on("beforeObserverCalls", (tr: Y.Transaction) => {
      twins.hear(tr);
      twins.brings();
    });
    heard(`cut:${who}-0`);
    heard(`cut:${who}-1`);
    for (let i = 2; i < 5; i++) {
      meta.delete(`cut:${who}-${i}`);
      expect(twins.forgotten()).toEqual([]);
    }
    meta.delete(`cut:${who}-0`);
    const gone = twins.forgotten();
    expect(gone.map(({ id }) => id)).toEqual(
      [0, 1, 2].map((i) => ({ client: who, clock: clock + i })),
    );
    expect(twins.forgotten()).toEqual([]);
    meta.delete(`cut:${who}-1`);
    expect(twins.forgotten()).toHaveLength(3);
    expect(words.toString()).toBe("abc");
    expect(performance.now() - since).toBeLessThan(1000);
  });

  it("EC-UND-23 a page that has notes already when its editor is made opens, and undo works there", async () => {
    const [ada] = await atOnce(["alpha", "beta"], enter("eta"));
    if (!ada) throw new Error("an editor");
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(ada.doc));
    const notes = [...doc.getMap("satrain-meta").keys()].filter((key) => key.startsWith("cut:"));
    expect(notes.length).toBeGreaterThan(0);
    const late = client({ doc });
    joins(late);
    expect(lines(late)).toEqual(["alpha", "b", "eta"]);
    caret(late, "eta", 3);
    type(late, "X");
    late.editor.commands.undo();
    expect(lines(late)).toEqual(["alpha", "b", "eta"]);
  });

  /** A block that comes from somebody else, as it is. */
  const push = (to: Client, kind: string, id: string, words: string): Y.XmlElement => {
    const line = new Y.XmlElement(kind);
    line.setAttribute("id", id);
    line.insert(0, [new Y.XmlText(words)]);
    to.doc.transact(() => to.doc.getXmlFragment("satrain").push([line]), "somebody");
    return line;
  };

  it("EC-UND-25 his move brings my letters back after my undo: my redo keeps them, and my undo takes them", async () => {
    const all = await atOnce(
      ["alpha", "beta", "gamma"],
      () => undefined,
      () => undefined,
    );
    const [ada, bob] = all;
    if (!ada || !bob) throw new Error("two editors");
    caret(ada, "alpha", 5);
    type(ada, "XY");
    await settled(all, (now) => expect(now).toEqual(["alphaXY", "beta", "gamma"]));
    // Before they hear of each other.
    ada.editor.commands.undo();
    bob.editor.blocks.move([idOf(bob, "alphaXY")], { after: idOf(bob, "gamma") });
    await settled(all, (now) => expect(now).toEqual(["beta", "gamma", "alphaXY"]));
    ada.editor.commands.redo();
    await settled(all, (now) => expect(now).toEqual(["beta", "gamma", "alphaXY"]));
    ada.editor.commands.undo();
    await settled(all, (now) => expect(now).toEqual(["beta", "gamma", "alpha"]));
    ada.editor.commands.redo();
    await settled(all, (now) => expect(now).toEqual(["beta", "gamma", "alphaXY"]));
  });

  it("EC-SYN-58 a line and the toggle that was made of it are both there: one toggle, with the words of both", async () => {
    const [ada, bob] = await atOnce(
      ["alpha", "beta"],
      (c) => {
        caret(c, "beta");
        c.editor.commands.insertToggle();
      },
      () => undefined,
    );
    if (!ada || !bob) throw new Error("two editors");
    await settled([ada, bob], (now) => expect(now).toEqual(["alpha", "beta", ""]));
    const id = ada.editor.blocks.list().find((block) => block.type === "toggle")?.id ?? "";
    push(ada, "paragraph", id, "beta of Bob");
    await settled([ada, bob], (now) => expect(now).toEqual(["alpha", "beta of Bob", ""]));
    expect(bob.editor.blocks.list().find((block) => block.id === id)?.type).toBe("toggle");
  });

  it("EC-SYN-71 a line gets another id because a block of another kind has it: it stays the element it is", async () => {
    const [ada, bob] = await atOnce(
      ["alpha", "beta"],
      () => undefined,
      () => undefined,
    );
    if (!ada || !bob) throw new Error("two editors");
    const id = idOf(ada, "alpha");
    const line = push(ada, "heading", id, "quite another");
    await settled([ada, bob], (now) => {
      expect(now).toEqual(["alpha", "beta", "quite another"]);
      expect(line.getAttribute("id")).not.toBe(id);
    });
    // Written anew instead, letters that somebody put in it at that moment would go with the old one.
    expect(line._item?.deleted).toBe(false);
  });
});
