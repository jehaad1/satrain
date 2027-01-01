// @vitest-environment jsdom
import { build } from "@satrain/core";
import { describe, expect, it } from "vitest";
import { Awareness, encodeAwarenessUpdate } from "y-protocols/awareness";
import * as Y from "yjs";
import { createRoomServer, type RoomSocket } from "../src/server.ts";
import { encode, MESSAGE } from "../src/wire.ts";
import { client, sleep } from "./helpers.ts";

const socket = () => {
  const closed: number[] = [];
  const it: RoomSocket = { send: () => undefined, close: (code = 0) => void closed.push(code) };
  return { it, closed };
};
/** What a page with this client id says about itself, `clock` times later. */
const saying = (id: number, clock: number, state: Record<string, unknown> | null) => {
  const doc = new Y.Doc();
  doc.clientID = id;
  const awareness = new Awareness(doc);
  for (let i = 0; i < clock; i++) awareness.setLocalState(state);
  const update = encodeAwarenessUpdate(awareness, [id]);
  awareness.destroy();
  return encode(MESSAGE.awareness, update);
};

describe("EC-SEC-19 a shared document with somebody hostile in it", () => {
  it("only the line of a person says who they are", async () => {
    const rooms = createRoomServer();
    const heard: Uint8Array[] = [];
    const ada = rooms.connect({ ...socket().it, send: (m) => void heard.push(m) }, "r");
    const eve = rooms.connect(socket().it, "r", { readOnly: true });
    await sleep(5);
    ada.receive(saying(1, 1, { user: { name: "Ada" } }));
    heard.length = 0;
    eve.receive(saying(1, 5, { user: { name: "Not Ada" } }));
    expect(heard).toEqual([]);
    await rooms.close();
  });

  it("whoever comes back is heard as soon as the old line is gone", async () => {
    const rooms = createRoomServer();
    const heard: Uint8Array[] = [];
    const bob = rooms.connect({ ...socket().it, send: (m) => void heard.push(m) }, "r");
    const old = rooms.connect(socket().it, "r");
    await sleep(5);
    bob.receive(saying(2, 1, { user: { name: "Bob" } }));
    old.receive(saying(1, 1, { user: { name: "Ada" } }));
    // The network changed: her new line is open before the server knows that the old one is dead.
    const asked: Uint8Array[] = [];
    const now = rooms.connect({ ...socket().it, send: (m) => void asked.push(m) }, "r");
    await sleep(5);
    now.receive(saying(1, 3, { user: { name: "Ada" } }));
    // Others send back what they hear, and say of people they do not hear that they are gone.
    bob.receive(saying(1, 1, { user: { name: "Ada" } }));
    bob.receive(saying(1, 2, null));
    [heard.length, asked.length] = [0, 0];
    old.close();
    const said = () => heard.map((m) => new TextDecoder().decode(m));
    expect(said()).toHaveLength(1); // that she is gone, and to Bob no question
    expect(said()[0]).toContain("null");
    expect(asked.at(-1)).toEqual(encode(MESSAGE.queryAwareness));
    now.receive(saying(1, 3, { user: { name: "Ada" } }));
    expect(said()[1]).toContain("Ada");
    now.close();
    expect(new TextDecoder().decode(heard.at(-1))).toContain("null");
    await rooms.close();
  });

  it("what waits for a room to open has a limit", async () => {
    const rooms = createRoomServer({
      maxMessageBytes: 1000,
      store: { load: () => new Promise(() => undefined), append: async () => undefined },
    });
    const { it: line, closed } = socket();
    const connection = rooms.connect(line, "r");
    for (let i = 0; i < 5000; i++) connection.receive(new Uint8Array(1000));
    expect(closed.length).toBeGreaterThan(0);
  });

  it("a cell over two billion columns does not stop the page", async () => {
    const cell = { type: "tableCell", content: [build.p(build.text("a"))] };
    const content = () =>
      build.doc({ type: "table", content: [{ type: "tableRow", content: [cell] }] }, build.p());
    const { doc, editor } = client({ seed: { creator: true, content } });
    await sleep(20);
    const find = (at: Y.XmlFragment | Y.XmlElement): Y.XmlElement | null => {
      for (const child of at.toArray()) {
        if (!(child instanceof Y.XmlElement)) continue;
        const hit = child.nodeName === "tableCell" ? child : find(child);
        if (hit) return hit;
      }
      return null;
    };
    const place = [...doc.share].find(([, v]) => v instanceof Y.XmlFragment)?.[0] ?? "";
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(doc));
    const theirs = find(other.getXmlFragment(place));
    expect(theirs).toBeTruthy();
    theirs?.setAttribute("colspan", 2_000_000_000 as unknown as string);
    const start = performance.now();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(other), "remote");
    await sleep(20);
    const spans: unknown[] = [];
    editor.tiptap.state.doc.descendants((n) => {
      if (n.type.name === "tableCell") spans.push(n.attrs["colspan"]);
    });
    const took = Math.round(performance.now() - start);
    editor.destroy();
    expect(Math.max(...spans.map(Number)), `drawn in ${took} ms`).toBeLessThanOrEqual(50);
  });
});
