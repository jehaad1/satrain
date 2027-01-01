// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { build, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { room } from "./sync-room.ts";

vi.setConfig({ testTimeout: 100_000 });

const p = (words: string): JSONObject => build.p(build.text(words));
const node = (type: string, content: readonly unknown[]): JSONObject =>
  ({ type, content }) as unknown as JSONObject;
const lineWith = (e: SatrainEditor, words: string): number => {
  let at = -1;
  e.tiptap.state.doc.descendants((n, pos) => {
    if (at < 0 && n.isTextblock && n.textContent.includes(words))
      at = pos + 1 + n.textContent.indexOf(words);
  });
  if (at < 0) throw new Error(`no words "${words}"`);
  return at;
};
const caretAfter = (e: SatrainEditor, words: string): void =>
  e.selection.set(lineWith(e, words) + words.length);
const type = (e: SatrainEditor, words: string): void => {
  for (const c of words) e.tiptap.view.dispatch(e.tiptap.state.tr.insertText(c));
};
const enter = (e: SatrainEditor, after: string, words = ""): void => {
  if (after) caretAfter(e, after);
  e.tiptap.commands.keyboardShortcut("Enter");
  type(e, words);
};
const lines = (e: SatrainEditor): string[] => {
  const out: string[] = [];
  e.tiptap.state.doc.descendants((n) => {
    if (n.isTextblock) out.push(n.textContent);
  });
  return out;
};

const TOGGLES = ["toggleBulletList", "toggleOrderedList", "toggleTaskList"] as const;
const toggle =
  (name: (typeof TOGGLES)[number]) =>
  (e: SatrainEditor): void => {
    caretAfter(e, "the target");
    e.commands[name]();
  };
/** What Ada does with the list. */
const ADA: Readonly<Record<string, (e: SatrainEditor) => void>> = {
  ...Object.fromEntries(TOGGLES.map((name) => [name, toggle(name)])),
  "turns all of it into numbers": (e) => {
    const [from, to] = [lineWith(e, "the target"), lineWith(e, "beside it") + 2];
    e.tiptap.commands.setTextSelection({ from, to });
    e.commands.toggleOrderedList();
  },
  "takes the line out and writes in it": (e) => {
    toggle("toggleBulletList")(e);
    caretAfter(e, "the target");
    type(e, "QQQ");
  },
  "deletes it": (e) => {
    const { doc, tr } = e.tiptap.state;
    e.tiptap.view.dispatch(tr.delete(0, doc.child(0).nodeSize));
  },
};
/** Where Bob presses Enter, and what he writes there. */
const BOB: Readonly<Record<string, readonly [(e: SatrainEditor) => void, ...string[]]>> = {
  "at the end": [(e) => enter(e, "target line", "zebraquagga walks"), "zebraquagga walks"],
  "in the middle": [(e) => enter(e, "the target", "zebraquagga"), "zebraquagga"],
  "and writes nothing": [(e) => enter(e, "the target")],
  "twice, with words in both": [
    (e) => {
      enter(e, "target line", "zebraquagga one");
      enter(e, "", "elephantine two");
    },
    "zebraquagga one",
    "elephantine two",
  ],
  "in the line below": [(e) => enter(e, "beside it", "zebraquagga walks"), "zebraquagga walks"],
  "and writes two letters": [(e) => enter(e, "target line", "zq"), "zq"],
};

/** `SATRAIN_LISTS=all`: each kind of list, 216 cases in about a minute and a half. */
const KINDS =
  process.env["SATRAIN_LISTS"] === "all" ? ["bulletList", "orderedList", "taskList"] : ["taskList"];

describe("EC-SYN-43 somebody changes a list while somebody else presses Enter in it (steps)", () => {
  for (const kind of KINDS)
    for (const [does, ada] of Object.entries(ADA))
      it(`${kind}, Ada ${does}: what each wrote is there once, on both pages`, async () => {
        const item = kind === "taskList" ? "taskItem" : "listItem";
        const list = node(
          kind,
          ["the target line", "beside it"].map((words) => node(item, [p(words)])),
        );
        let cases = 0;
        for (const [presses, [bob, ...words]] of Object.entries(BOB))
          for (const first of [0, 1]) {
            const { editors, down, settle } = await room(build.doc(list, p("last line of all")));
            const [a, b] = editors as [SatrainEditor, SatrainEditor];
            down.add(0).add(1);
            ada(a);
            bob(b);
            down.delete(first);
            await settle();
            down.clear();
            await settle();
            const page = lines(a).join("|");
            const count = (piece: string): number => page.split(piece).length - 1;
            const isGone = does === "deletes it";
            const found = Object.fromEntries(
              ["the target", "beside it", "last line of all", ...words].map((w) => [w, count(w)]),
            );
            expect(found, `Enter ${presses}, ${first ? "Bob" : "Ada"} first: ${page}`).toEqual({
              "the target": isGone ? 0 : 1,
              "beside it": isGone ? 0 : 1,
              "last line of all": 1,
              ...Object.fromEntries(words.map((w) => [w, 1])),
            });
            if (!isGone) expect(count("line"), page).toBe(2);
            expect(b.getJSON()).toEqual(a.getJSON());
            cases++;
          }
        expect(cases).toBe(12);
      });
});
