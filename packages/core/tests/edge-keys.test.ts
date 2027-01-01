// @vitest-environment jsdom
import { caretIn, outline, press, selectText, where } from "@satrain/testing";
import { afterEach, describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";
import { deleteCut } from "../src/paste/copy.ts";

const p = (s = ""): JSONObject => (s === "" ? build.p() : build.p(build.text(s)));
const n = (type: string, ...content: JSONObject[]): JSONObject => ({ type, content });
const li = (...content: JSONObject[]): JSONObject => n("listItem", ...content);
const ul = (...items: JSONObject[]): JSONObject => n("bulletList", ...items);
const ol = (...items: JSONObject[]): JSONObject => n("orderedList", ...items);
const todo = (checked: boolean, ...content: JSONObject[]): JSONObject => ({
  type: "taskItem",
  attrs: { checked },
  content,
});
const tl = (...items: JSONObject[]): JSONObject => n("taskList", ...items);
const quote = (...content: JSONObject[]): JSONObject => n("blockquote", ...content);
const callout = (...content: JSONObject[]): JSONObject => n("callout", ...content);
const cols = (...columns: JSONObject[][]): JSONObject =>
  n("columns", ...columns.map((c) => n("column", ...c)));

const open: SatrainEditor[] = [];
function mk(...blocks: JSONObject[]): SatrainEditor {
  const el = document.createElement("div");
  document.body.append(el);
  const e = createEditor({ preset: "blocks", content: build.doc(...blocks) });
  e.mount(el);
  open.push(e);
  return e;
}
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});

/** The caret in the first empty paragraph. */
function caretInEmpty(e: SatrainEditor): void {
  let at = -1;
  e.tiptap.state.doc.descendants((node, pos) => {
    if (at < 0 && node.type.name === "paragraph" && node.childCount === 0) at = pos + 1;
    return at < 0;
  });
  e.selection.set(at);
}

interface Case {
  readonly name: string;
  readonly page: readonly JSONObject[];
  /** The line the caret is in; none: the first empty one. */
  readonly line?: string;
  readonly gives: string;
  readonly caret: string;
}

function check(key: "Backspace" | "Delete", c: Case): void {
  const e = mk(...c.page);
  const was = outline(e);
  if (c.line === undefined) caretInEmpty(e);
  else caretIn(e, c.line, key === "Backspace" ? "before" : "after");
  press(e, key);
  expect(outline(e)).toBe(c.gives);
  expect(where(e)).toBe(c.caret);
  e.tiptap.state.doc.check();
  if (c.gives === was) return;
  press(e, "z", { mod: true });
  expect(outline(e)).toBe(was); // one step back
}

describe("EC-BHV-30 · Backspace at the start joins the line above, whatever holds it", () => {
  const cases: readonly Case[] = [
    {
      name: "after a quote, with another quote below that stays as it is",
      page: [quote(p("one")), p("two"), quote(p("three"))],
      line: "two",
      gives: 'doc[q[p"onetwo"] q[p"three"]]',
      caret: "one|two",
    },
    {
      name: "after a callout",
      page: [callout(p("a"), p("one")), p("two"), p("z")],
      line: "two",
      gives: 'doc[callout[p"a" p"onetwo"] p"z"]',
      caret: "one|two",
    },
    {
      name: "between two lists: the text joins and the lists are one",
      page: [ul(li(p("one"))), p("two"), ul(li(p("three")))],
      line: "two",
      gives: 'doc[ul[li[p"onetwo"] li[p"three"]]]',
      caret: "one|two",
    },
    {
      name: "an empty line between two lists goes, and the lists are one",
      page: [tl(todo(true, p("one"))), p(), tl(todo(false, p("three")))],
      gives: 'doc[tl[ti+[p"one"] ti[p"three"]]]',
      caret: "one|",
    },
    {
      name: "after a nested list: into its deepest last line",
      page: [ul(li(p("a"), ul(li(p("one"))))), p("two")],
      line: "two",
      gives: 'doc[ul[li[p"a" ul[li[p"onetwo"]]]]]',
      caret: "one|two",
    },
    {
      name: "lists of two kinds stay two",
      page: [ul(li(p("one"))), p(), ol(li(p("three")))],
      gives: 'doc[ul[li[p"one"]] ol[li[p"three"]]]',
      caret: "one|",
    },
    {
      name: "the only, empty line of a column: the column goes",
      page: [cols([p("one")], [p()]), p("z")],
      gives: 'doc[p"one" p"z"]',
      caret: "one|",
    },
    {
      name: "the first line of a column with text: nothing",
      page: [cols([p("one")], [p("two")]), p("z")],
      line: "two",
      gives: 'doc[columns[column[p"one"] column[p"two"]] p"z"]',
      caret: "|two",
    },
  ];
  for (const c of cases) it(c.name, () => check("Backspace", c));
});

describe("EC-BHV-31 · Delete at the end joins the line below, whatever holds it", () => {
  const cases: readonly Case[] = [
    {
      name: "before a quote of two lines: the quote goes on with the second",
      page: [p("one"), quote(p("two"), p("three"))],
      line: "one",
      gives: 'doc[p"onetwo" q[p"three"]]',
      caret: "one|two",
    },
    {
      name: "before a quote of one line: no empty quote is left",
      page: [p("one"), quote(p("two")), p("z")],
      line: "one",
      gives: 'doc[p"onetwo" p"z"]',
      caret: "one|two",
    },
    {
      name: "before a list",
      page: [p("one"), ul(li(p("two")), li(p("three")))],
      line: "one",
      gives: 'doc[p"onetwo" ul[li[p"three"]]]',
      caret: "one|two",
    },
    {
      name: "before an item with sub-items: they move up a level and stay",
      page: [p("one"), ul(li(p("two"), ul(li(p("x")))), li(p("three")))],
      line: "one",
      gives: 'doc[p"onetwo" ul[li[p"x"] li[p"three"]]]',
      caret: "one|two",
    },
    {
      name: "an item before an item with sub-items: it takes them",
      page: [ul(li(p("one")), li(p("two"), ul(li(p("x")))))],
      line: "one",
      gives: 'doc[ul[li[p"onetwo" ul[li[p"x"]]]]]',
      caret: "one|two",
    },
    {
      name: "at the end of a quote: the next line comes in as text",
      page: [quote(p("one")), p("two"), p("z")],
      line: "one",
      gives: 'doc[q[p"onetwo"] p"z"]',
      caret: "one|two",
    },
    {
      name: "at the end of a list: the next line, and the list after it is one with it",
      page: [ul(li(p("one"))), p("two"), ul(li(p("three")))],
      line: "one",
      gives: 'doc[ul[li[p"onetwo"] li[p"three"]]]',
      caret: "one|two",
    },
    {
      name: "a nested last item before an item: only the text moves",
      page: [ul(li(p("a"), ul(li(p("one")))), li(p("two")), li(p("three")))],
      line: "one",
      gives: 'doc[ul[li[p"a" ul[li[p"onetwo"]]] li[p"three"]]]',
      caret: "one|two",
    },
    {
      name: "an empty nested last item goes, and the next one stays as it is",
      page: [ul(li(p("a"), ul(li(p("x")), li(p()))), li(p("two")))],
      gives: 'doc[ul[li[p"a" ul[li[p"x"]]] li[p"two"]]]',
      caret: "|two",
    },
    {
      name: "an empty quote goes",
      page: [p("one"), quote(p()), p("two")],
      gives: 'doc[p"one" p"two"]',
      caret: "|two",
    },
    {
      name: "an empty callout goes",
      page: [p("one"), callout(p()), p("two")],
      gives: 'doc[p"one" p"two"]',
      caret: "|two",
    },
    {
      name: "an empty line between two lists goes, and the lists are one",
      page: [ul(li(p("one"))), p(), ul(li(p("two")))],
      gives: 'doc[ul[li[p"one"] li[p"two"]]]',
      caret: "|two",
    },
    {
      name: "an empty line before a heading goes, and the heading stays one",
      page: [p(), build.h(2, build.text("two"))],
      gives: 'doc[h2"two"]',
      caret: "|two",
    },
    {
      name: "the end of a column: nothing",
      page: [cols([p("one")], [p("two")]), p("z")],
      line: "one",
      gives: 'doc[columns[column[p"one"] column[p"two"]] p"z"]',
      caret: "one|",
    },
  ];
  for (const c of cases) it(c.name, () => check("Delete", c));
  it("the end of a quote before a table selects the table, and nothing is lost", () => {
    const table = n("table", n("tableRow", n("tableCell", p("c"))));
    const e = mk(quote(p("one")), table, p("z"));
    caretIn(e, "one");
    const was = outline(e);
    press(e, "Delete");
    expect(outline(e)).toBe(was);
    expect(where(e)).not.toBe("one|");
  });
});

describe("EC-BHV-35 · text and code never run into each other: the caret crosses, the words stay as they are", () => {
  const code: JSONObject = { type: "codeBlock", content: [build.text("code")] };
  const cases: readonly (Case & { readonly key: "Backspace" | "Delete" })[] = [
    {
      name: "Backspace at the start of a line after code",
      key: "Backspace",
      page: [code, p("two")],
      line: "two",
      gives: 'doc[code"code" p"two"]',
      caret: "code|",
    },
    {
      name: "Backspace in an empty line after code: the line goes",
      key: "Backspace",
      page: [code, p()],
      gives: 'doc[code"code"]',
      caret: "code|",
    },
    {
      name: "Delete at the end of code",
      key: "Delete",
      page: [code, p("two")],
      line: "code",
      gives: 'doc[code"code" p"two"]',
      caret: "code|",
    },
    {
      name: "Delete at the end of a line before code",
      key: "Delete",
      page: [p("two"), code],
      line: "two",
      gives: 'doc[p"two" code"code"]',
      caret: "|code",
    },
    {
      name: "Delete at the end of an item before code",
      key: "Delete",
      page: [ul(li(p("two"))), code],
      line: "two",
      gives: 'doc[ul[li[p"two"]] code"code"]',
      caret: "|code",
    },
    {
      name: "Delete in an empty line before code: the line goes",
      key: "Delete",
      page: [p("a"), p(), code],
      gives: 'doc[p"a" code"code"]',
      caret: "|code",
    },
  ];
  for (const c of cases) it(c.name, () => check(c.key, c));
});

describe("EC-BHV-36 · Backspace at the start of an indented line takes one indent away first", () => {
  it("step by step, then it joins the line above", () => {
    const e = mk(p("one"), build.node("paragraph", { indent: 2 }, build.text("two")));
    caretIn(e, "two", "before");
    press(e, "Backspace");
    expect(outline(e)).toBe('doc[p"one" p>1"two"]');
    press(e, "Backspace");
    press(e, "Backspace");
    expect(outline(e)).toBe('doc[p"onetwo"]');
    press(e, "z", { mod: true });
    press(e, "z", { mod: true });
    expect(outline(e)).toBe('doc[p"one" p>1"two"]');
  });
});

describe("EC-BHV-32 · what stood between two halves of a list goes: they are one list again", () => {
  const page = (): SatrainEditor =>
    mk(ol(li(p("one")), li(p("two"))), p("MID"), ol(li(p("three"))), p("z"));
  const whole = 'doc[ol[li[p"one"] li[p"two"] li[p"three"]] p"z"]';
  const midId = (e: SatrainEditor): string => {
    const node = (e.getJSON()["content"] as JSONObject[])[1] as { attrs: { id: string } };
    return node.attrs.id;
  };
  it("selected as a block and deleted", () => {
    for (const key of ["Backspace", "Delete"]) {
      const e = mk(...((page().getJSON()["content"] as JSONObject[]) ?? []));
      const was = outline(e);
      caretIn(e, "MID");
      press(e, "Escape");
      expect(where(e)).toBe("blocks:1");
      press(e, key);
      expect(outline(e)).toBe(whole);
      press(e, "z", { mod: true });
      expect(outline(e)).toBe(was);
    }
  });
  it("deleted by its id (the block menu, an agent)", () => {
    const e = page();
    expect(e.blocks.remove([midId(e)] as never)).toBe(true);
    expect(outline(e)).toBe(whole);
  });
  it("cut", () => {
    const e = page();
    caretIn(e, "MID");
    press(e, "Escape");
    deleteCut(e.tiptap.view);
    expect(outline(e)).toBe(whole);
  });
});

describe("EC-BHV-33 · Tab and Shift-Tab with several blocks selected act on all of them", () => {
  it("several items go under the one before, and come back, in order", () => {
    const e = mk(ul(li(p("one")), li(p("two")), li(p("three")), li(p("four"))));
    const was = outline(e);
    selectText(e, "two");
    caretIn(e, "two");
    press(e, "Escape");
    press(e, "ArrowDown", { shift: true });
    expect(where(e)).toBe("blocks:2");
    press(e, "Tab");
    expect(outline(e)).toBe('doc[ul[li[p"one" ul[li[p"two"] li[p"three"]]] li[p"four"]]]');
    expect(where(e)).toBe("blocks:2");
    press(e, "Tab", { shift: true });
    expect(outline(e)).toBe(was);
    expect(where(e)).toBe("blocks:2");
  });
  it("items below the lifted ones stay below them", () => {
    const e = mk(ul(li(p("one"), ul(li(p("two")), li(p("three")), li(p("four"))))));
    caretIn(e, "two");
    press(e, "Escape");
    press(e, "ArrowDown", { shift: true });
    press(e, "Tab", { shift: true });
    expect(outline(e)).toBe('doc[ul[li[p"one"] li[p"two"] li[p"three" ul[li[p"four"]]]]]');
  });
  it("several paragraphs get one indent each, in one undo step", () => {
    const e = mk(p("one"), p("two"), p("three"));
    const was = outline(e);
    caretIn(e, "one");
    press(e, "Escape");
    press(e, "ArrowDown", { shift: true });
    press(e, "Tab");
    expect(outline(e)).toBe('doc[p>1"one" p>1"two" p"three"]');
    press(e, "z", { mod: true });
    expect(outline(e)).toBe(was);
  });
  it("a text selection over several paragraphs does the same, and stays", () => {
    const e = mk(p("one"), p("two"), p("three"));
    e.selection.set(2, 8);
    press(e, "Tab");
    expect(outline(e)).toBe('doc[p>1"one" p>1"two" p"three"]');
    expect(e.tiptap.state.selection.from).toBe(2);
    expect(e.tiptap.state.selection.to).toBe(8);
  });
  it("one selected block leaves Tab to the browser: Esc, then Tab, is the way out", () => {
    const e = mk(p("one"), p("two"));
    caretIn(e, "one");
    press(e, "Escape");
    expect(press(e, "Tab")).toBe(false);
  });
  it("in a toggle's title Tab and Shift-Tab stay in the page", () => {
    const e = mk(build.toggle([build.text("title")], p("body")));
    caretIn(e, "title");
    expect(press(e, "Tab")).toBe(true);
    expect(press(e, "Tab", { shift: true })).toBe(true);
  });
});
