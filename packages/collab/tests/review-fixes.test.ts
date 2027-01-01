// @vitest-environment jsdom
import { build } from "@satrain/core";
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { type Client, client } from "./helpers.ts";
import { allLeave, caret, joins, lines, p, settled, type } from "./together.ts";

afterEach(allLeave);

/** Editors with these numbers on one page; nothing goes between them by itself. */
function people(numbers: readonly number[], ...page: readonly string[]): readonly Client[] {
  const first = client({ seed: { creator: true, content: () => build.doc(...page.map(p)) } });
  const all = numbers.map((clientID): Client => {
    const doc = new Y.Doc();
    doc.clientID = clientID;
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(first.doc), "remote");
    return client({ doc });
  });
  joins(first, ...all);
  return all;
}
const hears = (to: Client, from: Client): void =>
  Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc), "remote");
async function meet(all: readonly Client[], page: readonly string[]): Promise<void> {
  for (let round = 0; round < 3; round++) {
    for (const to of all) for (const from of all) if (to !== from) hears(to, from);
    await new Promise((done) => setTimeout(done, 80));
  }
  await settled(all, (now) => expect(now).toEqual(page));
}

describe("review: tests that turn red when a fix is taken out (Yjs)", () => {
  it("a228d0d: letters somebody put into the second text of a line stay when its writer moves it into the first", async () => {
    const [ada, bob, cem] = people([10, 20, 30], "", "end") as [Client, Client, Client]; // as-ok: three were asked for
    ada.editor.selection.set(1);
    type(ada, "AA");
    bob.editor.selection.set(1);
    type(bob, "BB");
    // Cem has only heard of Bob, so his letter goes into Bob's text and nobody joins the two yet.
    hears(cem, bob);
    cem.editor.selection.set(2);
    type(cem, "C");
    hears(bob, ada);
    expect(lines(bob)).toEqual(["AABB", "end"]);
    await meet([ada, bob, cem], ["AABCB", "end"]);
  });

  it("f32a4d8: letters that come in before a repair are there once, also when two people write in that very line", async () => {
    const all = people([10, 20], "alpha", "beta");
    const [ada, bob] = all as [Client, Client]; // as-ok: two were asked for
    const cem = new Y.Doc();
    Y.applyUpdate(cem, Y.encodeStateAsUpdate(ada.doc));
    const page = cem.getXmlFragment("satrain");
    const send = (): void => {
      for (const { doc } of all) Y.applyUpdate(doc, Y.encodeStateAsUpdate(cem), "remote");
    };
    const inside = new Y.XmlElement("toggleContent");
    inside.insert(
      0,
      ["left", "over"].map((words, i) => {
        const line = new Y.XmlElement("paragraph");
        line.setAttribute("id", `LEFTOVERLIN${i}`);
        line.insert(0, [new Y.XmlText(words)]);
        return line;
      }),
    );
    page.insert(1, [inside]);
    send();
    const alpha = page.get(0);
    const text = alpha instanceof Y.XmlElement ? alpha.get(0) : null;
    if (!(text instanceof Y.XmlText)) throw new Error("no line");
    text.insert(5, "CEM");
    send();
    caret(ada, "alphaCEM", 0);
    type(ada, "A");
    caret(bob, "alphaCEM", 2);
    type(bob, "B");
    await meet(all, ["AalBphaCEM", "left", "over", "beta"]);
  });

  it("a228d0d: a text that an older editor takes out without a note does not come back", async () => {
    const [ada] = people([10], "", "end") as [Client]; // as-ok: one was asked for
    ada.editor.selection.set(1);
    type(ada, "AA");
    const older = new Y.Doc();
    Y.applyUpdate(older, Y.encodeStateAsUpdate(ada.doc));
    const line = older.getXmlFragment("satrain").get(0);
    if (!(line instanceof Y.XmlElement)) throw new Error("no line");
    line.delete(0, line.length);
    Y.applyUpdate(ada.doc, Y.encodeStateAsUpdate(older), "remote");
    await settled([ada], (now) => expect(now).toEqual(["", "end"]));
  });
});
