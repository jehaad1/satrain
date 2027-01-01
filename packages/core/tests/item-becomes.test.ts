// @vitest-environment jsdom
import { caretIn, outline, press, where } from "@satrain/testing";
import { afterEach, describe, expect, it } from "vitest";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";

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
function caretInEmpty(e: SatrainEditor): void {
  let at = -1;
  e.tiptap.state.doc.descendants((node, pos) => {
    if (at < 0 && node.type.name === "paragraph" && node.childCount === 0) at = pos + 1;
    return at < 0;
  });
  e.selection.set(at);
}
/** The page without what is inside a new table, column or toggle. */
const brief = (e: SatrainEditor): string =>
  outline(e)
    .replace('table[tableRow[tableCell[p""]]]', "table")
    .replace(/columns\[column\[p""\] column\[p""\]\]/g, "columns");

type Run = (e: SatrainEditor) => boolean;
const CHOICES: readonly (readonly [string, Run, string])[] = [
  ["a heading", (e) => e.commands.setHeading({ level: 2 }), 'h2""'],
  ["text", (e) => e.commands.setParagraph(), 'p""'],
  ["a quote", (e) => e.commands.toggleBlockquote(), 'q[p""]'],
  ["a callout", (e) => e.commands.insertBlock("callout"), 'callout[p""]'],
  ["code", (e) => e.commands.toggleCodeBlock(), "code"],
  ["a toggle", (e) => e.commands.insertToggle(), 'toggle[summary body[p""]]'],
  ["columns", (e) => e.commands.insertBlock("columns"), "columns"],
  ["a table", (e) => e.commands.insertTable({ rows: 1, cols: 1, withHeaderRow: false }), "table"],
  ["contents", (e) => e.commands.insertBlock("toc"), "toc"],
];

describe("EC-LST-15 · a block chosen in an empty item takes the place of the item", () => {
  for (const [name, run, made] of CHOICES) {
    it(`${name}: in the middle of a task list, in one undo step`, () => {
      const e = mk(tl(todo(true, p("one")), todo(false, p()), todo(true, p("three"))), p("z"));
      const was = outline(e);
      caretInEmpty(e);
      expect(run(e)).toBe(true);
      expect(brief(e)).toBe(`doc[tl[ti+[p"one"]] ${made} tl[ti+[p"three"]] p"z"]`);
      press(e, "z", { mod: true });
      expect(outline(e)).toBe(was);
    });
    it(`${name}: first, last and only`, () => {
      const first = mk(ul(li(p()), li(p("two"))), p("z"));
      caretInEmpty(first);
      run(first);
      expect(brief(first)).toBe(`doc[${made} ul[li[p"two"]] p"z"]`);
      const last = mk(ul(li(p("one")), li(p())), p("z"));
      caretInEmpty(last);
      run(last);
      expect(brief(last)).toBe(`doc[ul[li[p"one"]] ${made} p"z"]`);
      const only = mk(p("a"), ul(li(p())), p("z"));
      caretInEmpty(only);
      run(only);
      expect(brief(only)).toBe(`doc[p"a" ${made} p"z"]`);
    });
    it(`${name}: in a nested list it stays under its parent item, and the outer list is whole`, () => {
      const e = mk(ul(li(p("one"), ul(li(p("x")), li(p()), li(p("y")))), li(p("four"))));
      caretInEmpty(e);
      run(e);
      expect(brief(e)).toBe(`doc[ul[li[p"one" ul[li[p"x"]] ${made} ul[li[p"y"]]] li[p"four"]]]`);
    });
  }
  it("the numbers go on below it", () => {
    const e = mk(ol(li(p("one")), li(p("two")), li(p()), li(p("three"))));
    caretInEmpty(e);
    e.commands.insertTable();
    const lists = (e.getJSON()["content"] as JSONObject[]).filter(
      (b) => b["type"] === "orderedList",
    );
    expect(lists[1]?.["attrs"]).toMatchObject({ start: 3 });
  });
  it("the page has no two blocks with one id", () => {
    const e = mk(ul(li(p("one")), li(p()), li(p("two"))));
    caretInEmpty(e);
    e.commands.insertBlock("callout");
    const ids: unknown[] = [];
    e.tiptap.state.doc.descendants((node) => {
      if (node.attrs["id"]) ids.push(node.attrs["id"]);
    });
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("EC-LST-16 · an item with text that becomes another block keeps its words, and one level of the list", () => {
  const cases: readonly (readonly [string, Run, string])[] = [
    ["a heading", (e) => e.commands.setHeading({ level: 2 }), 'h2"two"'],
    ["text", (e) => e.commands.setParagraph(), 'p"two"'],
    ["a quote", (e) => e.commands.toggleBlockquote(), 'q[p"two"]'],
    ["code", (e) => e.commands.toggleCodeBlock(), 'code"two"'],
    ["a toggle", (e) => e.commands.insertToggle(), 'toggle[summary"two" body[p""]]'],
  ];
  for (const [name, run, made] of cases) {
    it(`${name}`, () => {
      const e = mk(ul(li(p("one")), li(p("two")), li(p("three"))));
      const was = outline(e);
      caretIn(e, "two");
      expect(run(e)).toBe(true);
      expect(outline(e)).toBe(`doc[ul[li[p"one"]] ${made} ul[li[p"three"]]]`);
      press(e, "z", { mod: true });
      expect(outline(e)).toBe(was);
    });
    it(`${name}: what is under the item goes on in the list below`, () => {
      const e = mk(ul(li(p("one")), li(p("two"), ul(li(p("x")))), li(p("three"))));
      caretIn(e, "two");
      run(e);
      expect(outline(e)).toBe(`doc[ul[li[p"one"]] ${made} ul[li[p"x"] li[p"three"]]]`);
    });
  }
  it("several items at once", () => {
    const e = mk(ul(li(p("one")), li(p("two")), li(p("three"))));
    e.selection.set(4, 11);
    e.commands.setHeading({ level: 2 });
    expect(outline(e)).toBe('doc[h2"one" h2"two" ul[li[p"three"]]]');
  });
  it("a quote around a list is taken off the list, not the item off the quote", () => {
    const e = mk(n("blockquote", ul(li(p("one")), li(p("two")))));
    caretIn(e, "two");
    e.commands.toggleBlockquote();
    expect(outline(e)).toBe('doc[ul[li[p"one"] li[p"two"]]]');
  });
  it("can() says what the command does", () => {
    const e = mk(ul(li(p("one"))));
    caretIn(e, "one");
    expect(e.can().toggleBlockquote()).toBe(true);
  });
});

describe("EC-LST-17 · a block put in at an item with text", () => {
  const page = (): SatrainEditor => {
    const e = mk(ul(li(p("one")), li(p("two")), li(p("three"))), p("z"));
    caretIn(e, "two");
    return e;
  };
  it("a table and a callout go under its text and belong to it", () => {
    const a = page();
    a.commands.insertTable({ rows: 1, cols: 1, withHeaderRow: false });
    expect(brief(a)).toBe('doc[ul[li[p"one"] li[p"two" table] li[p"three"]] p"z"]');
    const b = page();
    b.commands.insertBlock("callout");
    expect(brief(b)).toBe('doc[ul[li[p"one"] li[p"two" callout[p""]] li[p"three"]] p"z"]');
    expect(where(b)).toBe("|");
  });
  it("also at a later line of it, and an empty one makes way", () => {
    const at = (word: string, type: string): string => {
      const e = mk(ul(li(p("one"), p("more"), p("last")), li(p("two"))), p("z"));
      caretIn(e, word);
      e.commands.insertBlock(type);
      return brief(e);
    };
    expect(at("more", "callout")).toBe(
      'doc[ul[li[p"one" p"more" callout[p""] p"last"] li[p"two"]] p"z"]',
    );
    expect(at("last", "columns")).toBe(
      'doc[ul[li[p"one" p"more" p"last"]] columns ul[li[p"two"]] p"z"]',
    );
    const blank = mk(ul(li(p("one"), build.p(), p("last"))), p("z"));
    blank.selection.set(blank.tiptap.state.doc.child(0).child(0).child(0).nodeSize + 3);
    blank.commands.insertBlock("callout");
    expect(brief(blank)).toBe('doc[ul[li[p"one" callout[p""] p"last"]] p"z"]');
  });
  it("what goes across the page parts the list right there", () => {
    const e = page();
    e.commands.insertBlock("columns");
    expect(brief(e)).toBe('doc[ul[li[p"one"] li[p"two"]] columns ul[li[p"three"]] p"z"]');
  });
  it("columns never go into a column", () => {
    const e = mk(n("columns", n("column", p("a")), n("column", p("b"))), p("z"));
    caretIn(e, "a");
    e.commands.insertBlock("columns");
    expect(brief(e)).toBe('doc[columns[column[p"a"] column[p"b"]] columns p"z"]');
  });
});

describe("EC-LST-04 · another kind of list for some items: only they change, the lists around stay whole", () => {
  const bullets = (e: SatrainEditor): boolean => e.commands.toggleBulletList();
  const numbers = (e: SatrainEditor): boolean => e.commands.toggleOrderedList();
  const tasks = (e: SatrainEditor): boolean => e.commands.toggleTaskList();
  const cases: readonly (readonly [string, readonly JSONObject[], string, string, Run, string])[] =
    [
      [
        "one in the middle",
        [ul(li(p("a")), li(p("b")), li(p("c")))],
        "b",
        "b",
        numbers,
        'doc[ul[li[p"a"]] ol[li[p"b"]] ul[li[p"c"]]]',
      ],
      [
        "to tasks",
        [ul(li(p("a")), li(p("b")), li(p("c")))],
        "b",
        "b",
        tasks,
        'doc[ul[li[p"a"]] tl[ti[p"b"]] ul[li[p"c"]]]',
      ],
      [
        "the first: it joins the list of its new kind above",
        [ol(li(p("a"))), ul(li(p("b")), li(p("c")))],
        "b",
        "b",
        numbers,
        'doc[ol[li[p"a"] li[p"b"]] ul[li[p"c"]]]',
      ],
      [
        "the last: it joins the one below",
        [ul(li(p("a")), li(p("b"))), tl(todo(true, p("c")))],
        "b",
        "b",
        tasks,
        'doc[ul[li[p"a"]] tl[ti[p"b"] ti+[p"c"]]]',
      ],
      [
        "several",
        [ul(li(p("a")), li(p("b")), li(p("c")), li(p("d")))],
        "b",
        "c",
        tasks,
        'doc[ul[li[p"a"]] tl[ti[p"b"] ti[p"c"]] ul[li[p"d"]]]',
      ],
      [
        "one in a nested list",
        [ul(li(p("a"), ul(li(p("x")), li(p("b")), li(p("y")))), li(p("c")))],
        "b",
        "b",
        tasks,
        'doc[ul[li[p"a" ul[li[p"x"]] tl[ti[p"b"]] ul[li[p"y"]]] li[p"c"]]]',
      ],
      [
        "its sub-items keep their kind",
        [ul(li(p("b"), ul(li(p("x")))), li(p("c")))],
        "b",
        "b",
        numbers,
        'doc[ol[li[p"b" ul[li[p"x"]]]] ul[li[p"c"]]]',
      ],
      [
        "across levels",
        [ul(li(p("b"), ul(li(p("c")), li(p("x")))), li(p("d")))],
        "b",
        "c",
        numbers,
        'doc[ol[li[p"b" ol[li[p"c"]] ul[li[p"x"]]]] ul[li[p"d"]]]',
      ],
      [
        "lines and items together",
        [p("a"), ul(li(p("b"))), build.h(2, build.text("c"))],
        "a",
        "c",
        bullets,
        'doc[ul[li[p"a"] li[p"b"] li[p"c"]]]',
      ],
      [
        "off: all of them are items of that kind",
        [ul(li(p("a")), li(p("b")), li(p("c")))],
        "b",
        "c",
        bullets,
        'doc[ul[li[p"a"]] p"b" p"c"]',
      ],
      [
        "off in a nested list",
        [ul(li(p("a"), ul(li(p("x")), li(p("b")), li(p("y")))))],
        "b",
        "b",
        bullets,
        'doc[ul[li[p"a" ul[li[p"x"]] p"b" ul[li[p"y"]]]]]',
      ],
    ];
  for (const [name, page, from, to, run, gives] of cases)
    it(name, () => {
      const e = mk(...page);
      const was = outline(e);
      caretIn(e, to, "after");
      const end = e.tiptap.state.selection.to;
      caretIn(e, from, "before");
      if (from !== to) e.selection.set(e.tiptap.state.selection.from, end);
      expect(run(e)).toBe(true);
      expect(outline(e)).toBe(gives);
      e.tiptap.state.doc.check();
      if (from === to) expect(where(e)).toBe(`|${from}`);
      press(e, "z", { mod: true });
      expect(outline(e)).toBe(was);
    });
  it("the numbers above and below go on", () => {
    const e = mk(ol(li(p("a")), li(p("b")), li(p("c"))));
    caretIn(e, "b");
    bullets(e);
    const last = (e.getJSON()["content"] as JSONObject[])[2];
    expect(last?.["attrs"]).toMatchObject({ start: 2 });
  });
  it("an item keeps its id and its color", () => {
    const e = mk(ul({ type: "listItem", attrs: { textColor: "red" }, content: [p("a")] }));
    const id = e.tiptap.state.doc.nodeAt(1)?.attrs["id"];
    caretIn(e, "a");
    numbers(e);
    expect(e.tiptap.state.doc.nodeAt(1)?.attrs).toMatchObject({ id, textColor: "red" });
  });
});

describe("EC-SEL-53 · a choice over lines of many kinds holds for all of them", () => {
  it("text: a title and code beside a list are text too, and a quote around them stays", () => {
    const e = mk(
      build.h(1, build.text("title")),
      ul(li(p("dot"))),
      n("blockquote", p("said"), ul(li(p("in it")))),
      n("codeBlock", build.text("code")),
    );
    const before = outline(e);
    e.selection.set(1, e.tiptap.state.doc.content.size - 1);
    expect(e.commands.setParagraph()).toBe(true);
    expect(outline(e)).toBe('doc[p"title" p"dot" q[p"said" p"in it"] p"code"]');
    e.commands.undo();
    expect(outline(e)).toBe(before);
  });
});
