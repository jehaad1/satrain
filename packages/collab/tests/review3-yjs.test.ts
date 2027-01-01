// @vitest-environment jsdom
// Found by the third review. Each test says what a person sees on the page.
import { build, type JSONObject, type SatrainEditor } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { type Client, client, sleep } from "./helpers.ts";
import { allLeave, idOf, joins, lines, p } from "./together.ts";

vi.setConfig({ testTimeout: 40_000 });
afterEach(() => allLeave());

const caretAfter = (e: SatrainEditor, words: string): void =>
  e.tiptap.state.doc.descendants((n, pos) => {
    if (n.isTextblock && n.textContent.includes(words))
      e.selection.set(pos + 1 + n.textContent.indexOf(words) + words.length);
  });
const hears = (to: Client, from: Client): void =>
  Y.applyUpdate(to.doc, Y.encodeStateAsUpdate(from.doc, Y.encodeStateVector(to.doc)), "remote");

describe("EC-SYN-80 a line becomes code while somebody puts a thing in it", () => {
  const things: Record<string, [JSONObject, string]> = {
    mention: [
      {
        type: "mention",
        attrs: { label: "Sara", kind: "user", targetId: "7" },
      } as unknown as JSONObject,
      "Sara",
    ],
    formula: [{ type: "mathInline", attrs: { latex: "x^2" } } as unknown as JSONObject, "x^2"],
  };
  for (const [name, [thing, words]] of Object.entries(things))
    it(`the words of a ${name} stay, once`, async () => {
      const content = (): JSONObject => build.doc(p("the target line"), p("the last line"));
      const ada = client({ seed: { creator: true, content } });
      const doc = new Y.Doc();
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(ada.doc), "remote");
      const bob = client({ doc });
      joins(ada, bob);
      caretAfter(ada.editor, "the target");
      ada.editor.tiptap.commands.insertContent(thing);
      bob.editor.blocks.turnInto(idOf(bob, "the target line"), "codeBlock");
      for (let round = 0; round < 3; round++) {
        hears(ada, bob);
        hears(bob, ada);
        await sleep(20);
      }
      const page = lines(ada).join("|");
      expect(page.split(words).length - 1, page).toBe(1);
      expect(lines(bob)).toEqual(lines(ada));
    });
});

describe("EC-SYN-82 a page that was read-only may be written on again", () => {
  it("what was to be put right is put right then", async () => {
    const content = (): JSONObject => build.doc(p("hello"), p("the end"));
    const ada = client({ seed: { creator: true, content } });
    joins(ada);
    await sleep(10);
    ada.editor.setMode("readOnly");
    const place = [...ada.doc.share].find(([, v]) => v instanceof Y.XmlFragment)?.[0] ?? "";
    const other = new Y.Doc();
    Y.applyUpdate(other, Y.encodeStateAsUpdate(ada.doc));
    const twins = ["one", "two"].map((words) => {
      const line = new Y.XmlElement("paragraph");
      line.setAttribute("id", "AAAAAAAAAAAA");
      line.insert(0, [new Y.XmlText(words)]);
      return line;
    });
    other.getXmlFragment(place).insert(1, twins);
    Y.applyUpdate(ada.doc, Y.encodeStateAsUpdate(other), "remote");
    await sleep(3000);
    const ids = (): readonly unknown[] =>
      ada.editor.tiptap.state.doc.children.map((block) => block.attrs["id"]);
    expect(new Set(ids()).size).toBeLessThan(ids().length); // it waits: this page writes nothing
    ada.editor.setMode("edit");
    await sleep(3000);
    expect(new Set(ids()).size).toBe(ids().length); // before anybody touched a key
  });
});
