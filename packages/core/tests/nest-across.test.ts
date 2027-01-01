// @vitest-environment jsdom
import { caretIn, outline, press } from "@satrain/testing";
import { afterEach, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";

const p = (s: string): JSONObject => (s === "" ? build.p() : build.p(build.text(s)));
const n = (type: string, ...content: JSONObject[]): JSONObject => ({ type, content });
const li = (...content: JSONObject[]): JSONObject => n("listItem", ...content);
const ul = (...items: JSONObject[]): JSONObject => n("bulletList", ...items);
const ol = (...items: JSONObject[]): JSONObject => n("orderedList", ...items);
const tl = (...items: JSONObject[]): JSONObject => n("taskList", ...items);
const done = (...content: JSONObject[]): JSONObject => ({
  type: "taskItem",
  attrs: { checked: true },
  content,
});

let editor: SatrainEditor | undefined;
afterEach(() => {
  editor?.destroy();
  document.body.replaceChildren();
});
function mk(...blocks: JSONObject[]): SatrainEditor {
  editor = createEditor({ preset: "blocks", content: build.doc(...blocks) });
  editor.mount(document.body.appendChild(document.createElement("div")));
  return editor;
}
/** The code of these keys comes with their first use. */
const loaded = async (): Promise<void> => {
  await import("../src/placement/late.ts");
  await new Promise((done) => setTimeout(done, 0));
};

it("EC-LST-18 Shift-Tab takes a task out of a bullet and it stays a ticked task; Tab puts it back; one step each", async () => {
  const e = mk(ul(li(p("one"), tl(done(p("two")))), li(p("three"))));
  const was = outline(e);
  caretIn(e, "two", "after");
  press(e, "Tab", { shift: true });
  await loaded();
  const out = outline(e);
  expect(out).toMatchInlineSnapshot(`"doc[ul[li[p"one"]] tl[ti+[p"two"]] ul[li[p"three"]]]"`);
  expect(e.tiptap.state.selection.$head.parent.textContent).toBe("two");
  press(e, "Tab");
  await loaded();
  expect(outline(e)).toBe(was);
  e.commands.undo();
  expect(outline(e)).toBe(out);
  e.commands.undo();
  expect(outline(e)).toBe(was);
});

it("EC-LST-18 what stood below the task inside the bullet goes with it, in order, ids and all", async () => {
  const e = mk(
    ul(li(p("one"), tl(done(p("a")), done(p("b")), done(p("c"))), p("tail")), li(p("z"))),
  );
  const words = e.getText();
  caretIn(e, "b", "after");
  press(e, "Tab", { shift: true });
  await loaded();
  expect(outline(e)).toMatchInlineSnapshot(
    `"doc[ul[li[p"one" tl[ti+[p"a"]]]] tl[ti+[p"b" tl[ti+[p"c"]] p"tail"]] ul[li[p"z"]]]"`,
  );
  expect(e.getText().replace(/\s/g, "")).toBe(words.replace(/\s/g, ""));
  const ids: unknown[] = [];
  e.tiptap.state.doc.descendants((node) => void (node.attrs["id"] && ids.push(node.attrs["id"])));
  expect(new Set(ids).size).toBe(ids.length);
});

it("EC-LST-18 several tasks at once", async () => {
  const e = mk(ol(li(p("one"), tl(done(p("a")), done(p("b")))), li(p("z"))));
  caretIn(e, "a", "before");
  const { from } = e.tiptap.state.selection;
  caretIn(e, "b", "after");
  e.selection.set(from, e.tiptap.state.selection.to);
  press(e, "Tab", { shift: true });
  await loaded();
  expect(outline(e)).toMatchInlineSnapshot(
    `"doc[ol[li[p"one"]] tl[ti+[p"a"] ti+[p"b"]] ol[li[p"z"]]]"`,
  );
});

it("EC-LST-18 Backspace at its start and Enter in an empty one go one level up too", async () => {
  const e = mk(ul(li(p("one"), tl(done(p("two")))), li(p("three"))));
  caretIn(e, "two", "before");
  press(e, "Backspace");
  await loaded();
  expect(outline(e)).toMatchInlineSnapshot(
    `"doc[ul[li[p"one"]] tl[ti+[p"two"]] ul[li[p"three"]]]"`,
  );
  editor?.destroy();
  const f = mk(ul(li(p("one"), tl(done(p("two")), done(p("")))), li(p("three"))));
  caretIn(f, "two", "after");
  f.selection.set(f.tiptap.state.selection.head + 4);
  press(f, "Enter");
  await loaded();
  expect(outline(f)).toMatchInlineSnapshot(
    `"doc[ul[li[p"one" tl[ti+[p"two"]]]] tl[ti+[p""]] ul[li[p"three"]]]"`,
  );
});
