// @vitest-environment jsdom
import { build } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Awareness, applyAwarenessUpdate } from "y-protocols/awareness";
import * as Y from "yjs";
import { createRoomServer } from "../src/server.ts";
import { encode, MESSAGE, reader } from "../src/wire.ts";
import { client, sleep } from "./helpers.ts";
import { allLeave, joins, lines, p } from "./together.ts";

vi.setConfig({ testTimeout: 40_000 });
afterEach(() => allLeave());

const bytes = (words: string): Uint8Array => new TextEncoder().encode(words);
/** What a line says about the person with this id, letter for letter. */
const says = (id: number, clock: number, state: string): Uint8Array =>
  encode(MESSAGE.awareness, encode(1, id, clock, bytes(state)));
const named = (name: string): string => JSON.stringify({ user: { name } });

/** A room, somebody who only listens, and what they see of the others. */
async function listening() {
  const errors: unknown[] = [];
  const rooms = createRoomServer({ onError: (e: unknown) => void errors.push(e) } as never);
  const seen = new Awareness(new Y.Doc());
  const line = (hear?: (m: Uint8Array) => void) =>
    rooms.connect({ send: (m) => hear?.(m), close: () => undefined }, "r");
  line((m) => {
    const r = reader(m);
    if (r.number() === MESSAGE.awareness) applyAwarenessUpdate(seen, r.bytes(), "room");
  });
  await sleep(20);
  const names = (): unknown[] =>
    [...seen.getStates()]
      .filter(([id]) => id !== seen.clientID)
      .map(([, s]) => (s["user"] as { name?: string } | undefined)?.name);
  const end = async (): Promise<void> => {
    seen.destroy();
    await rooms.close().catch(() => undefined);
  };
  return { line, names, errors, end };
}

describe("EC-SEC-19 the last word that is kept for another line", () => {
  it("is no matter for the line that closes", async () => {
    const { line, end } = await listening();
    const [ada, eve] = [line(), line()];
    await sleep(20);
    ada.receive(says(1, 1, named("Ada")));
    eve.receive(says(1, 2, "{"));
    expect(() => ada.close()).not.toThrow();
    await end();
  });

  it("is the one of the person who came back, not of a third line that counted higher", async () => {
    const { line, names, end } = await listening();
    const [old, back, eve] = [line(), line(), line()];
    await sleep(20);
    old.receive(says(1, 1, named("Ada")));
    back.receive(says(1, 2, named("Ada")));
    eve.receive(says(1, 900, named("Not Ada")));
    old.close();
    back.receive(says(1, 901, named("Ada")));
    await sleep(20);
    expect(names()).toEqual(["Ada"]);
    await end();
  });

  it("brings nobody back who has left", async () => {
    const { line, names, end } = await listening();
    const [ada, eve] = [line(), line()];
    await sleep(20);
    ada.receive(says(1, 1, named("Ada")));
    eve.receive(says(1, 2, named("Not Ada")));
    ada.close();
    await sleep(20);
    expect(names()).toEqual([]);
    await end();
  });
});

describe("EC-SEC-19 what no editor would write in the shared document", () => {
  const put = (make: () => Y.XmlElement) => async () => {
    const content = () => build.doc(p("hello"), p("end"));
    const ada = client({ seed: { creator: true, content } });
    joins(ada);
    await sleep(10);
    const place = [...ada.doc.share].find(([, v]) => v instanceof Y.XmlFragment)?.[0] ?? "";
    const bob = new Y.Doc();
    Y.applyUpdate(bob, Y.encodeStateAsUpdate(ada.doc));
    const theirs = bob.getXmlFragment(place);
    const errors: string[] = [];
    const deliver = async (): Promise<void> => {
      try {
        Y.applyUpdate(ada.doc, Y.encodeStateAsUpdate(bob, Y.encodeStateVector(ada.doc)), "remote");
      } catch (e) {
        errors.push(String(e));
      }
      await sleep(20);
    };
    theirs.insert(1, [make()]);
    await deliver();
    const line = new Y.XmlElement("paragraph");
    line.insert(0, [new Y.XmlText("words of Bob")]);
    theirs.insert(theirs.length, [line]);
    await deliver();
    const follows = lines(ada).includes("words of Bob");
    // Ada goes on writing: what Bob wrote must not go away for everybody.
    ada.editor.selection.set(1);
    ada.editor.tiptap.view.dispatch(ada.editor.tiptap.state.tr.insertText("MINE"));
    await sleep(20);
    const kept = ada.doc.getXmlFragment(place).toString().includes("words of Bob");
    const saved = ((): string => {
      try {
        ada.editor.getHTML();
        return JSON.stringify(ada.editor.getJSON()) ? "" : "empty";
      } catch (e) {
        return String(e);
      }
    })();
    expect({ errors, follows, kept, saved }).toEqual({
      errors: [],
      follows: true,
      kept: true,
      saved: "",
    });
  };
  const nested = (depth: number) => (): Y.XmlElement => {
    let one = new Y.XmlElement("paragraph");
    one.insert(0, [new Y.XmlText("deep")]);
    for (let i = 0; i < depth; i++) {
      const quote = new Y.XmlElement("blockquote");
      quote.insert(0, [one]);
      one = quote;
    }
    return one;
  };
  it(
    "an element with an odd name",
    put(() => new Y.XmlElement("text")),
  );
  it(
    "an odd number",
    put(() => {
      const one = new Y.XmlElement("paragraph");
      one.setAttribute("textColor", 5n as unknown as string);
      return one;
    }),
  );
  it("31 quotes in each other", put(nested(31)));
  it("32 quotes in each other", put(nested(32)));
});
