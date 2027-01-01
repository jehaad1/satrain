// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { createMemoryAuthority } from "../src/engine.ts";
import {
  build,
  createContentEngine,
  createEditor,
  type JSONObject,
  openOtSync,
  type SatrainEditor,
} from "../src/index.ts";
import { room } from "./sync-room.ts";

const p = (words: string): JSONObject => build.p(build.text(words));
const node = (type: string, content: readonly unknown[], attrs = {}): JSONObject =>
  ({ type, attrs, content }) as unknown as JSONObject;
const LISTS: Record<string, JSONObject> = {
  bulletList: node("bulletList", [
    node("listItem", [p("the target line")]),
    node("listItem", [p("beside it")]),
  ]),
  taskList: node("taskList", [
    node("taskItem", [p("the target line")]),
    node("taskItem", [p("beside it")]),
  ]),
};
const caretAfter = (e: SatrainEditor, words: string): void => {
  let at = -1;
  e.tiptap.state.doc.descendants((n, pos) => {
    const i = n.isTextblock ? n.textContent.indexOf(words) : -1;
    if (i >= 0 && at < 0) at = pos + 1 + i + words.length;
  });
  if (at < 0) throw new Error(`no words "${words}"`);
  e.selection.set(at);
};
const type = (e: SatrainEditor, words: string): void => {
  for (const c of words) e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(c));
};
/** The lines of the page, a mention as its name. */
const lines = (e: SatrainEditor): string[] => {
  const out: string[] = [];
  e.tiptap.state.doc.descendants((n) => {
    if (n.isTextblock)
      out.push(n.textBetween(0, n.content.size, "", (l) => String(l.attrs["label"] ?? "")));
  });
  return out;
};
const count = (all: readonly string[], words: string): number =>
  all.join("|").split(words).length - 1;

/** Ada acts and Bob writes before they hear of each other. `first` reaches the server first. */
async function atOnce(
  content: JSONObject[],
  first: "ada" | "bob",
  ada: (e: SatrainEditor) => void,
  bob: (e: SatrainEditor) => void,
): Promise<string[]> {
  const { editors, down, settle } = await room(build.doc(...content), 2);
  const [a, b] = editors as [SatrainEditor, SatrainEditor];
  down.add(0).add(1);
  ada(a);
  bob(b);
  down.delete(first === "ada" ? 0 : 1);
  await settle();
  down.clear();
  await settle();
  expect(a.getJSON()).toEqual(b.getJSON());
  return lines(a);
}

describe("EC-SYN-43 the list of a line changes while somebody presses Enter in it", () => {
  const enters: Record<string, [string, string]> = {
    "at its end": ["target line", "zebraquagga walks"],
    "in its middle": ["the target", "zebraquagga"],
  };
  const toggles = [
    ["bulletList", "toggleBulletList"],
    ["taskList", "toggleBulletList"],
    ["taskList", "toggleOrderedList"],
  ] as const;
  for (const [list, toggle] of toggles)
    for (const [where, [after, words]] of Object.entries(enters))
      it(`${list}, ${toggle}, Enter ${where}: every word is there once`, async () => {
        const page = await atOnce(
          [LISTS[list] as JSONObject, p("last line of all")],
          "ada",
          (e) => {
            caretAfter(e, "the target");
            e.commands[toggle]();
          },
          (e) => {
            caretAfter(e, after);
            e.tiptap.commands.keyboardShortcut("Enter");
            type(e, words);
          },
        );
        for (const once of ["the target", "zebraquagga", "beside it", "last line of all"])
          expect([once, count(page, once)], page.join("|")).toEqual([once, 1]);
      });
});

describe("EC-SYN-79 with steps, a line becomes code while somebody mentions a person in it", () => {
  for (const first of ["ada", "bob"] as const)
    it(`${first} first: the mention or its words stay`, async () => {
      const page = await atOnce(
        [p("the target line"), p("last line of all")],
        first,
        (e) => {
          const block = e.blocks.list().find((b) => b.text === "the target line");
          if (block) e.blocks.turnInto(block.id, "codeBlock");
        },
        (e) => {
          caretAfter(e, "the target");
          e.tiptap.commands.insertContent({
            type: "mention",
            attrs: { label: "Sara", kind: "user", targetId: "7" },
          });
        },
      );
      expect(count(page, "Sara"), page.join("|")).toBe(1);
    });
});

describe("two honest editors hold the same page after one of them puts something in", () => {
  const features = { columns: true, toc: true } as const;
  const engine = createContentEngine({ preset: "document", features });
  const own = engine.toHTML(
    build.doc(
      node("columns", [
        node("column", [p("a")], { width: 1.5 }),
        node("column", [p("b")], { width: 2 }),
      ]),
      node("toc", [], { minLevel: 2, maxLevel: 3 }),
    ),
  );
  const paste = (e: SatrainEditor, html: string): void => {
    const event = new Event("paste", { bubbles: true, cancelable: true });
    Object.assign(event, {
      clipboardData: {
        getData: (t: string) => (t === "text/html" ? html : ""),
        types: ["text/html"],
        files: [],
        items: [],
      },
    });
    e.tiptap.view.dom.dispatchEvent(event);
  };
  const ways: Record<string, (e: SatrainEditor) => void> = {
    "own HTML of columns and a table of contents": (e) => void e.tiptap.commands.insertContent(own),
    "a pasted picture with a width over the page": (e) =>
      paste(
        e,
        '<figure class="satrain-image" data-width="250" data-ratio="99"><img src="https://example.com/x.png"></figure>',
      ),
  };
  for (const [name, put] of Object.entries(ways))
    it(name, async () => {
      const authority = createMemoryAuthority(
        engine.compiled.schema,
        engine.load(build.doc(p("start"))).json,
      );
      const make = async (clientId: string) => {
        const sync = await openOtSync({ transport: authority, clientId });
        const e = createEditor({ preset: "document", features, sync });
        const el = document.createElement("div");
        document.body.append(el);
        e.mount(el);
        return e;
      };
      const [a, b] = [await make("ada"), await make("bob")];
      a.selection.set(1);
      put(a);
      await vi.advanceTimersByTimeAsync(500);
      const [mine, theirs] = [a.getJSON(), b.getJSON()];
      a.destroy();
      b.destroy();
      expect(JSON.stringify(theirs)).not.toBe(
        JSON.stringify(engine.load(build.doc(p("start"))).json),
      );
      expect(theirs).toEqual(mine);
    });
});
