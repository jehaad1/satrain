// @vitest-environment jsdom
import { caretIn, outline, type } from "@satrain/testing";
import { afterEach, describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";

const p = (s = ""): JSONObject => (s === "" ? build.p() : build.p(build.text(s)));
const n = (kind: string, ...content: JSONObject[]): JSONObject => ({ type: kind, content });
const li = (...content: JSONObject[]): JSONObject => n("listItem", ...content);
const ul = (...items: JSONObject[]): JSONObject => n("bulletList", ...items);
const ol = (...items: JSONObject[]): JSONObject => n("orderedList", ...items);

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
/** Type `keys` at the start of the line "two" and give the page back; one undo must bring the typed letters back. */
function typed(keys: string, ...blocks: JSONObject[]): string {
  const e = mk(...blocks);
  const was = outline(e);
  caretIn(e, "two", "before");
  type(e, keys);
  const now = outline(e);
  while (e.can().undo()) e.commands.undo();
  expect(outline(e)).toBe(was);
  e.destroy();
  editor = undefined;
  return now;
}

describe("EC-INP-28 a Markdown shortcut in a list item does what the `/` menu does there", () => {
  const list = ul(li(p("one")), li(p("two"), ul(li(p("kid")))), li(p("three")));
  it.each([
    ["# ", 'doc[ul[li[p"one"]] h1"two" ul[li[p"kid"] li[p"three"]]]'],
    ["> ", 'doc[ul[li[p"one"]] q[p"two"] ul[li[p"kid"] li[p"three"]]]'],
    ["```js ", 'doc[ul[li[p"one"]] code"two" ul[li[p"kid"] li[p"three"]]]'],
    ["---", 'doc[ul[li[p"one"]] hr p"two" ul[li[p"kid"] li[p"three"]]]'],
    ["1. ", 'doc[ul[li[p"one"]] ol[li[p"two" ul[li[p"kid"]]]] ul[li[p"three"]]]'],
    ["[x] ", 'doc[ul[li[p"one"]] tl[ti+[p"two" ul[li[p"kid"]]]] ul[li[p"three"]]]'],
    ["- ", 'doc[ul[li[p"one"] li[p"- two" ul[li[p"kid"]]] li[p"three"]]]'],
  ])("%s", (keys, gives) => {
    expect(typed(keys, list)).toBe(gives);
  });
});

describe("EC-INP-29 a line made an item goes into the lists next to it", () => {
  it("joins the bullets above and below", () => {
    expect(typed("- ", ul(li(p("one"))), p("two"), ul(li(p("three"))))).toBe(
      'doc[ul[li[p"one"] li[p"two"] li[p"three"]]]',
    );
  });
  it("goes on a numbered list when the number is the next one, and starts another when it is not", () => {
    const above = ol(li(p("one")));
    expect(typed("2. ", above, p("two"))).toBe('doc[ol[li[p"one"] li[p"two"]]]');
    expect(typed("5) ", above, p("two"))).toBe('doc[ol[li[p"one"]] ol[li[p"two"]]]');
  });
  it("starts at the number that was typed", () => {
    const e = mk(p("two"));
    caretIn(e, "two", "before");
    type(e, "5. ");
    expect(e.tiptap.state.doc.firstChild?.attrs["start"]).toBe(5);
  });
});

it("EC-INP-28 the line keeps its id, color, alignment and direction", () => {
  const attrs = { id: "keepkeepkeep", textColor: "red", textAlign: "center", dir: "rtl" };
  const e = mk(ul(li({ ...p("two"), attrs })));
  caretIn(e, "two", "before");
  type(e, "## ");
  const line = e.tiptap.state.doc.firstChild;
  expect(line?.type.name).toBe("heading");
  expect(line?.attrs).toMatchObject({ ...attrs, level: 2 });
});
