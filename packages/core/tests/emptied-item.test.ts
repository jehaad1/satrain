// @vitest-environment jsdom
import { caretIn, outline, press } from "@satrain/testing";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { edgeKeys } from "../src/features/behaviors/edge-keys.ts";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";

const { p: para, text, ul, toggle } = build;
const p = (value: string): JSONObject => para(text(value));
const n = (type: string, attrs: object, ...content: JSONObject[]): JSONObject => ({
  type,
  attrs: { ...attrs },
  content,
});
const task = (checked: boolean, ...content: JSONObject[]): JSONObject =>
  n("taskItem", { checked }, ...content);
const tasks = (...items: JSONObject[]): JSONObject => n("taskList", {}, ...items);

let editor: SatrainEditor | undefined;
beforeAll(async () => {
  await edgeKeys.load();
});
afterEach(() => {
  editor?.destroy();
  document.body.replaceChildren();
});
/** The words from the middle of `from` to the middle of `to` are selected. */
function select(content: JSONObject, from: string, to: string): SatrainEditor {
  const e = createEditor({ preset: "blocks", content });
  editor = e;
  e.mount(document.body.appendChild(document.createElement("div")));
  const at = (words: string): number => {
    caretIn(e, words, "after");
    return e.tiptap.state.selection.head - words.length / 2;
  };
  const [a, b] = [at(from), at(to)];
  e.tiptap.commands.setTextSelection({ from: a, to: b });
  return e;
}
const list = tasks(task(true, p("done"), tasks(task(false, p("under")))), task(false, p("next")));

describe("EC-LST-21 words are selected from above into an item with sub-items, and taken away", () => {
  it("no empty item is left: its sub-items stand where it stood, one undo brings all back", () => {
    const e = select(build.doc(p("line"), list), "line", "done");
    const was = outline(e);
    press(e, "Backspace");
    expect(outline(e)).toBe('doc[p"line" tl[ti[p"under"] ti[p"next"]]]');
    e.commands.undo();
    expect(outline(e)).toBe(was);
  });
  it("words typed over them do the same, and the caret is behind the words", () => {
    const e = select(build.doc(p("line"), list), "line", "done");
    e.tiptap.view.dispatch(e.tiptap.state.tr.insertText("X"));
    expect(outline(e)).toBe('doc[p"liXne" tl[ti[p"under"] ti[p"next"]]]');
    expect(e.tiptap.state.selection.$head.parentOffset).toBe(3);
  });
  it("from an item: they go under that item", () => {
    const e = select(build.doc(ul([p("word")]), list), "word", "done");
    press(e, "Delete");
    expect(outline(e)).toBe('doc[ul[li[p"wone" tl[ti[p"under"]]]] tl[ti[p"next"]]]');
  });
  it("a second line of the item stands for it, and a toggle is not touched", () => {
    const two = tasks(task(true, p("done"), p("more")));
    const e = select(build.doc(p("line"), two), "line", "done");
    press(e, "Backspace");
    expect(outline(e)).toBe('doc[p"line" tl[ti+[p"more"]]]');
    e.destroy();
    const t = select(build.doc(p("line"), toggle([text("name")], p("in it"))), "line", "name");
    press(t, "Backspace");
    expect(outline(t)).toBe('doc[p"lime" toggle[summary body[p"in it"]]]');
  });
});
