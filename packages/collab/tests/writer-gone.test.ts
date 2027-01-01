// @vitest-environment jsdom
import { type BlockId, build, type JSONObject, type SatrainEditor } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sleep } from "./helpers.ts";
import { world } from "./rooms.ts";

let w: ReturnType<typeof world>;
afterEach(() => w?.end());
const { doc, h, p, text, ul } = build;

const page = (): JSONObject =>
  doc(
    h(1, text("Plan")),
    p(text("first line")),
    p(text("second line")),
    ul([p(text("one"))], [p(text("two"))]),
  );

const line = (e: SatrainEditor, starts: string): { at: number; size: number; id: BlockId } => {
  let found = { at: -1, size: 0, id: "" as BlockId }; // as-ok: checked below
  e.tiptap.state.doc.descendants((n, pos) => {
    if (found.at < 0 && n.isTextblock && n.textContent.startsWith(starts))
      found = { at: pos, size: n.content.size, id: n.attrs["id"] as BlockId }; // as-ok: every block has one
  });
  expect(found.at, `a line that starts with ${starts}`).toBeGreaterThanOrEqual(0);
  return found;
};
const caret = (e: SatrainEditor, starts: string, offset?: number): void => {
  const { at, size } = line(e, starts);
  e.selection.set(at + 1 + (offset ?? size));
};
const type = (e: SatrainEditor, words: string): void => {
  e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(words));
};

const WORDS = " and then ada wrote this";

/** What Bob does to the block that Ada writes in. */
const BLOCK_CHANGES: Readonly<Record<string, (bob: SatrainEditor) => void>> = {
  "turns it into a heading": (bob) => {
    caret(bob, "second");
    bob.commands.setHeading({ level: 2 });
  },
  "moves it": (bob) => {
    bob.blocks.move(line(bob, "second").id, { before: line(bob, "first").id });
  },
  "moves another line past it": (bob) => {
    bob.blocks.move(line(bob, "first").id, { after: line(bob, "second").id });
  },
  "joins it with the line before": (bob) => {
    caret(bob, "second", 0);
    bob.tiptap.commands.joinBackward();
  },
};

const once = (shown: string, words: string): void => {
  expect(shown.split(words), `"${words}" in ${JSON.stringify(shown)}`).toHaveLength(2);
};

/** Everybody here, and somebody who comes afterwards, sees the words, each exactly once. */
async function everybodySees(people: readonly SatrainEditor[], words: string): Promise<void> {
  const late = w.join("dan").editor;
  await vi.waitFor(
    () => {
      for (const e of [...people, late]) once(e.getText(), words);
      expect(new Set([...people, late].map((e) => JSON.stringify(e.getJSON()))).size).toBe(1);
    },
    { timeout: 2500, interval: 20 },
  );
}

async function opened(names: readonly string[], lag = 0): Promise<SatrainEditor[]> {
  w = world({ lag: () => lag });
  const people = names.map((name, i) => w.join(name, i === 0 ? { content: page() } : {}).editor);
  await vi.waitFor(
    () => {
      for (const e of people) expect(e.getText()).toContain("two");
    },
    { timeout: 4000 },
  );
  return people;
}

describe("EC-SYN-47 · words in a block that moved are there when their writer has left", {
  timeout: 30_000,
}, () => {
  for (const [name, change] of Object.entries(BLOCK_CHANGES))
    for (const others of [[], ["cem"]] as const)
      it(`Bob ${name} offline${others.length > 0 ? ", a third person here" : ""}`, async () => {
        const [ada, bob, ...rest] = (await opened(["ada", "bob", ...others])) as [
          SatrainEditor,
          SatrainEditor,
        ];
        w.cut("bob");
        change(bob);
        caret(ada, "second");
        type(ada, WORDS);
        await sleep(100);
        ada.destroy();
        await sleep(50);
        w.back("bob");
        await everybodySees([bob, ...rest], WORDS.trim());
      });

  it("Bob converts it while Ada types and leaves, on a slow line", async () => {
    const [ada, bob] = (await opened(["ada", "bob"], 60)) as [SatrainEditor, SatrainEditor];
    caret(bob, "second");
    caret(ada, "second");
    bob.commands.setHeading({ level: 2 });
    type(ada, WORDS);
    // Her words have reached the server, Bob's heading has not reached her yet: one message takes 60 ms.
    await sleep(75);
    expect(ada.blocks.list().filter((block) => block.type === "heading")).toHaveLength(1);
    ada.destroy();
    await everybodySees([bob], WORDS.trim());
  });

  it("Bob moves a list offline, Ada adds an item to it and leaves", async () => {
    const [ada, bob] = (await opened(["ada", "bob"])) as [SatrainEditor, SatrainEditor];
    w.cut("bob");
    const list = bob.blocks.list().find((b) => b.type === "bulletList");
    if (!list) throw new Error("a list expected");
    bob.blocks.move(list.id, { before: line(bob, "first").id });
    caret(ada, "two");
    ada.tiptap.commands.splitListItem("listItem");
    type(ada, "three by ada");
    await sleep(100);
    ada.destroy();
    await sleep(50);
    w.back("bob");
    await everybodySees([bob], "three by ada");
  });

  it("Bob moves it to the end offline", async () => {
    const [ada, bob] = (await opened(["ada", "bob"])) as [SatrainEditor, SatrainEditor];
    w.cut("bob");
    const list = bob.blocks.list().find((b) => b.type === "bulletList");
    if (!list) throw new Error("a list expected");
    bob.blocks.move(line(bob, "second").id, { after: list.id });
    caret(ada, "second");
    type(ada, WORDS);
    await sleep(100);
    ada.destroy();
    await sleep(50);
    w.back("bob");
    await everybodySees([bob], WORDS.trim());
  });

  it("while Ada stays, her words come back once and not twice", async () => {
    const [ada, bob] = (await opened(["ada", "bob"])) as [SatrainEditor, SatrainEditor];
    w.cut("bob");
    caret(bob, "second");
    bob.commands.setHeading({ level: 2 });
    caret(ada, "second");
    type(ada, WORDS);
    await sleep(100);
    w.back("bob");
    await sleep(600);
    await everybodySees([ada, bob], WORDS.trim());
  });

  it("what Ada took out again stays out", async () => {
    const [ada, bob] = (await opened(["ada", "bob"])) as [SatrainEditor, SatrainEditor];
    w.cut("bob");
    caret(bob, "second");
    bob.commands.setHeading({ level: 2 });
    caret(ada, "second");
    type(ada, " kept NOT");
    const { size, at } = line(ada, "second");
    ada.tiptap.view.dispatch(ada.tiptap.state.tr.delete(at + 1 + size - 4, at + 1 + size));
    await sleep(100);
    ada.destroy();
    await sleep(50);
    w.back("bob");
    await everybodySees([bob], "kept");
    expect(bob.getText()).not.toContain("NOT");
  });

  it("two of three who wrote in it left, and a third one wrote there as well", async () => {
    const [ada, bob, cem, eve] = (await opened(["ada", "bob", "cem", "eve"])) as [
      SatrainEditor,
      SatrainEditor,
      SatrainEditor,
      SatrainEditor,
    ];
    w.cut("bob");
    bob.blocks.move(line(bob, "second").id, { before: line(bob, "first").id });
    for (const [e, words] of [
      [ada, " ADA"],
      [cem, " CEM"],
      [eve, " EVE"],
    ] as const) {
      caret(e, "second");
      type(e, words);
      await sleep(40);
    }
    ada.destroy();
    eve.destroy();
    await sleep(50);
    w.back("bob");
    await everybodySees([bob, cem], "ADA");
    for (const words of ["CEM", "EVE", "second line"]) once(bob.getText(), words);
  });

  it("a block that went for good comes back once when two people wrote a lot in it and left", async () => {
    const [ada, bob, cem] = (await opened(["ada", "bob", "cem"])) as [
      SatrainEditor,
      SatrainEditor,
      SatrainEditor,
    ];
    w.cut("bob");
    bob.blocks.remove(line(bob, "second").id);
    for (const [e, words] of [
      [ada, " ada wrote all of this"],
      [cem, " and cem wrote this here"],
    ] as const) {
      caret(e, "second");
      type(e, words);
      await sleep(40);
    }
    ada.destroy();
    cem.destroy();
    await sleep(50);
    w.back("bob");
    await everybodySees([bob], "ada wrote all of this");
    once(bob.getText(), "and cem wrote this here");
    once(bob.getText(), "second line");
  });

  it("a block that Bob deletes on purpose stays deleted", async () => {
    const [ada, bob] = (await opened(["ada", "bob"])) as [SatrainEditor, SatrainEditor];
    w.cut("bob");
    bob.blocks.remove(line(bob, "second").id);
    caret(ada, "second");
    type(ada, " ok");
    await sleep(100);
    ada.destroy();
    await sleep(50);
    w.back("bob");
    await sleep(800);
    expect(bob.getText()).not.toContain("second line");
  });
});

describe("EC-SYN-47 · what is written in an empty line that somebody takes away", {
  timeout: 30_000,
}, () => {
  /** An empty line behind the second one, with Ada's caret in it. */
  const withEmptyLine = async (): Promise<[SatrainEditor, SatrainEditor]> => {
    const [ada, bob] = (await opened(["ada", "bob"])) as [SatrainEditor, SatrainEditor];
    caret(ada, "second");
    ada.tiptap.commands.splitBlock();
    await vi.waitFor(() => expect(bob.blocks.list()).toHaveLength(ada.blocks.list().length));
    return [ada, bob];
  };
  /** Bob's Backspace in the empty line. */
  const takeAway = (bob: SatrainEditor): void => {
    const { at, size } = line(bob, "second");
    bob.selection.set(at + 1 + size + 2);
    bob.tiptap.commands.joinBackward();
    expect(line(bob, "second").size).toBe(size);
  };

  it("one word comes back", async () => {
    const [ada, bob] = await withEmptyLine();
    w.cut("bob");
    takeAway(bob);
    type(ada, "hey");
    await sleep(50);
    w.back("bob");
    await everybodySees([ada, bob], "hey");
  });

  it("also when its writer left", async () => {
    const [ada, bob] = await withEmptyLine();
    w.cut("bob");
    takeAway(bob);
    type(ada, "hey");
    await sleep(100);
    ada.destroy();
    await sleep(50);
    w.back("bob");
    await everybodySees([bob], "hey");
  });

  for (const left of [false, true])
    it(`words of two people${left ? " who left" : ""}`, async () => {
      const [ada, bob, cem] = (await opened(["ada", "bob", "cem"])) as [
        SatrainEditor,
        SatrainEditor,
        SatrainEditor,
      ];
      caret(ada, "second");
      ada.tiptap.commands.splitBlock();
      await vi.waitFor(() => expect(cem.blocks.list()).toHaveLength(ada.blocks.list().length));
      await vi.waitFor(() => expect(bob.blocks.list()).toHaveLength(ada.blocks.list().length));
      const { at, size } = line(cem, "second");
      cem.selection.set(at + 1 + size + 2);
      w.cut("bob");
      takeAway(bob);
      type(ada, "hey");
      await sleep(40);
      type(cem, "you");
      await sleep(100);
      if (left) for (const e of [ada, cem]) e.destroy();
      await sleep(50);
      w.back("bob");
      await everybodySees(left ? [bob] : [ada, bob, cem], "hey");
      once(bob.getText(), "you");
    });
});
