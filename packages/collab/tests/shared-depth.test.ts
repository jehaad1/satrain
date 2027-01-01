// @vitest-environment jsdom
import { build } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { createRoomServer } from "../src/server.ts";
import { encode, MESSAGE, reader, SYNC } from "../src/wire.ts";
import { cleansDeep } from "../src/words/deep.ts";
import { client, sleep } from "./helpers.ts";
import { allLeave, joins, lines, p } from "./together.ts";

vi.setConfig({ testTimeout: 40_000 });
afterEach(() => allLeave());

/** Every text in a shared document with how deep it is, without a call inside a call. */
function textsOf(root: Y.XmlFragment): Map<string, number> {
  const out = new Map<string, number>();
  const open = root.toArray().map((one) => ({ one, deep: 1 }));
  for (let at = open.pop(); at; at = open.pop()) {
    const { one, deep } = at;
    if (one instanceof Y.XmlText) out.set(one.toString(), deep);
    else if (one instanceof Y.XmlElement)
      open.push(...one.toArray().map((child) => ({ one: child, deep: deep + 1 })));
  }
  return out;
}

describe("EC-SEC-19 blocks inside each other, more than any page has", () => {
  for (const depth of [32, 99, 100, 101, 300, 5000])
    it(`${depth} quotes: every word is on the page and stays in the document`, async () => {
      const content = () => build.doc(p("hello"), p("end"));
      const ada = client({ seed: { creator: true, content } });
      joins(ada);
      await sleep(10);
      const place = [...ada.doc.share].find(([, v]) => v instanceof Y.XmlFragment)?.[0] ?? "";
      // Bob has no editor: what he holds in the end is what anybody else in the room holds.
      const bob = new Y.Doc();
      Y.applyUpdate(bob, Y.encodeStateAsUpdate(ada.doc));
      const theirs = bob.getXmlFragment(place);
      const send = (from: Y.Doc, to: Y.Doc): void =>
        Y.applyUpdate(to, Y.encodeStateAsUpdate(from, Y.encodeStateVector(to)), "remote");
      let one = new Y.XmlElement("blockquote");
      theirs.insert(1, [one]);
      for (let i = 1; i <= depth; i++) {
        const next = new Y.XmlElement(i === depth ? "paragraph" : "blockquote");
        one.insert(0, [next]);
        one = next;
      }
      one.insert(0, [new Y.XmlText("deep")]);
      send(bob, ada.doc);
      // Live, change by change.
      ada.doc.on("update", (update: Uint8Array) => Y.applyUpdate(bob, update, "remote"));
      const line = new Y.XmlElement("paragraph");
      line.insert(0, [new Y.XmlText("words of Bob")]);
      theirs.insert(theirs.length, [line]);
      send(bob, ada.doc);
      await sleep(20);
      expect(lines(ada)).toEqual(["hello", "deep", "end", "words of Bob"]);
      // Ada goes on writing, and what is too deep is put right: nothing may go away for Bob.
      ada.editor.selection.set(1);
      ada.editor.tiptap.view.dispatch(ada.editor.tiptap.state.tr.insertText("MINE"));
      await sleep(400);
      send(ada.doc, bob);
      const there = textsOf(theirs);
      expect([...there.keys()].sort()).toEqual(["MINEhello", "deep", "end", "words of Bob"]);
      expect(there.get("deep")).toBeLessThanOrEqual(103);
      expect(lines(ada)).toEqual(["MINEhello", "deep", "end", "words of Bob"]);
      expect(JSON.stringify(ada.editor.getJSON())).toContain("words of Bob");
    });
});

describe("EC-SEC-19 blocks very deep in each other, in a room", () => {
  it("goes away again, and the room goes on for the others", async () => {
    const errors: unknown[] = [];
    const rooms = createRoomServer({ onError: (e) => void errors.push(e) });
    const heard = new Y.Doc();
    const ada = rooms.connect(
      {
        send(message) {
          const r = reader(message);
          if (r.number() === MESSAGE.sync && r.number() === SYNC.update)
            Y.applyUpdate(heard, r.bytes());
        },
        close: () => undefined,
      },
      "r",
    );
    const [eve, bob] = [0, 1].map(() =>
      rooms.connect({ send: () => undefined, close: () => undefined }, "r"),
    );
    await sleep(5);
    const update = (doc: Y.Doc, since?: Uint8Array): Uint8Array<ArrayBuffer> =>
      encode(MESSAGE.sync, SYNC.update, Y.encodeStateAsUpdate(doc, since));
    const deep = new Y.Doc();
    cleansDeep(deep);
    let one: Y.XmlFragment | Y.XmlElement = deep.getXmlFragment("satrain");
    for (let i = 0; i < 2500; i++) {
      const next = new Y.XmlElement("blockquote");
      one.insert(0, [next]);
      one = next;
    }
    eve?.receive(update(deep));
    deep.getXmlFragment("satrain").delete(0, 1);
    eve?.receive(update(deep));
    const words = new Y.Doc();
    words.getText("t").insert(0, "words of Bob");
    bob?.receive(update(words));
    expect(heard.getText("t").toString()).toBe("words of Bob");
    expect(errors).toEqual([]);
    ada.close();
    await rooms.close();
  });
});
