// @vitest-environment jsdom
// Found by the third review. Each test says what a person sees on the page.
import { describe, expect, it } from "vitest";
import { build, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { room } from "./sync-room.ts";

const p = (words: string): JSONObject => build.p(build.text(words));
const list = (type: string, item: string, ...words: string[]): JSONObject =>
  ({
    type,
    content: words.map((w) => ({ type: item, content: [p(w)] })),
  }) as unknown as JSONObject;
const caretAt = (e: SatrainEditor, words: string, by = words.length): void => {
  let at = -1;
  e.tiptap.state.doc.descendants((n, pos) => {
    const i = n.isTextblock ? n.textContent.indexOf(words) : -1;
    if (i >= 0 && at < 0) at = pos + 1 + i + by;
  });
  if (at < 0) throw new Error(`no words "${words}"`);
  e.selection.set(at);
};
const type = (e: SatrainEditor, words: string): void => {
  for (const c of words) e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(c));
};
/** The lines of the page, a mention as its name and a formula as its source. */
const lines = (e: SatrainEditor): string[] => {
  const out: string[] = [];
  e.tiptap.state.doc.descendants((n) => {
    if (n.isTextblock)
      out.push(
        n.textBetween(0, n.content.size, "", (l) =>
          String(l.attrs["label"] ?? l.attrs["latex"] ?? ""),
        ),
      );
  });
  return out;
};

/** Ada and Bob work before they hear of each other. `first` reaches the server first. */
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

describe("EC-SYN-79 a new item comes back, and both wrote in another line", () => {
  const goes: Record<string, (e: SatrainEditor) => void> = {
    "the list is deleted": (e) => {
      const top = e.tiptap.state.doc.firstChild;
      if (top) e.tiptap.view.dispatch(e.tiptap.state.tr.delete(0, top.nodeSize));
    },
    "the list is moved": (e) => {
      const { state, view } = e.tiptap;
      const top = state.doc.firstChild;
      if (top)
        view.dispatch(
          state.tr.delete(0, top.nodeSize).insert(state.doc.content.size - top.nodeSize, top),
        );
    },
  };
  for (const [name, go] of Object.entries(goes))
    for (const item of ["a", "1", "to"])
      for (const first of ["ada", "bob"] as const)
        it(`${name}, the item says "${item}", ${first} first: that line keeps every letter`, async () => {
          const page = await atOnce(
            [list("bulletList", "listItem", "the target line", "beside it"), p("the last line")],
            first,
            (e) => {
              caretAt(e, "the last line", 0);
              type(e, "Call Sara at 11 today: ");
              go(e);
            },
            (e) => {
              caretAt(e, "the last line");
              type(e, " and send 10 cats to Mona");
              caretAt(e, "target line");
              e.tiptap.commands.keyboardShortcut("Enter");
              type(e, item);
            },
          );
          expect(page).toContain("Call Sara at 11 today: the last line and send 10 cats to Mona");
        });
});

describe("EC-SYN-79 a line becomes code while somebody writes words and a thing in it", () => {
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
    for (const first of ["ada", "bob"] as const)
      it(`${name}, ${first} first: its words stay`, async () => {
        const page = await atOnce(
          [p("the target line"), p("the last line")],
          first,
          (e) => {
            const block = e.blocks.list().find((b) => b.text === "the target line");
            if (block) e.blocks.turnInto(block.id, "codeBlock");
          },
          (e) => {
            caretAt(e, "the target");
            type(e, " ask ");
            e.tiptap.commands.insertContent(thing);
          },
        );
        expect(page[0]).toContain("the target ask ");
        expect(page[0]).toContain(words);
      });
});
