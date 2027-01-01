import { afterEach, describe, expect, it } from "vitest";
import { turnBlocks } from "../src/engine.ts";
import { build, createEditor, type JSONObject, type SatrainEditor } from "../src/index.ts";

let editor: SatrainEditor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

const { node, text } = build;
const p = (t: string): JSONObject => node("paragraph", {}, ...(t ? [text(t)] : []));
const items = (list: string, ...of: (string | JSONObject[])[]): JSONObject =>
  node(
    list,
    {},
    ...of.map((x) =>
      node(
        list === "taskList" ? "taskItem" : "listItem",
        {},
        ...(typeof x === "string" ? [p(x)] : x),
      ),
    ),
  );
const toggle = (title: string, ...body: JSONObject[]): JSONObject =>
  node("toggle", {}, node("toggleSummary", {}, text(title)), node("toggleContent", {}, ...body));
const code = (t: string): JSONObject => node("codeBlock", {}, text(t));
const table = (t: string): JSONObject =>
  node("table", {}, node("tableRow", {}, node("tableCell", {}, p(t))));

const SHORT: Readonly<Record<string, string>> = {
  paragraph: "p",
  bulletList: "ul",
  orderedList: "ol",
  taskList: "tl",
  listItem: "",
  taskItem: "",
  blockquote: "quote",
  codeBlock: "code",
  toggleSummary: "",
  toggleContent: "",
};
type Doc = SatrainEditor["tiptap"]["state"]["doc"];
const shape = (n: Doc): string => {
  if (n.isText) return n.text ?? "";
  if (n.type.name === "hardBreak") return "/";
  const name = `${SHORT[n.type.name] ?? n.type.name}${n.type.name === "heading" ? n.attrs["level"] : ""}`;
  const start =
    n.type.name === "orderedList" && n.attrs["start"] !== 1 ? `@${n.attrs["start"]}` : "";
  return `${name}${start}(${n.children.map(shape).join(n.isTextblock ? "" : " ")})`;
};
const page = (e: SatrainEditor): string =>
  e.tiptap.state.doc.children
    .map(shape)
    .join(" ")
    .replace(/^p\(above\) /, "")
    .replace(/ p\(below\)$/, "");

const TARGETS: Readonly<Record<string, { type: string; attrs?: Record<string, unknown> }>> = {
  text: { type: "paragraph" },
  heading: { type: "heading", attrs: { level: 1 } },
  bullets: { type: "bulletList" },
  numbers: { type: "orderedList" },
  tasks: { type: "taskList" },
  toggle: { type: "toggle" },
  quote: { type: "blockquote" },
  callout: { type: "callout" },
  code: { type: "codeBlock" },
};

/** Turn the blocks from the one that starts with `first` to the one that starts with `last`, both of kind `of` (`*`: any on the page). */
function turn(blocks: JSONObject[], of: string, first: string, to: string, last = first): string {
  editor?.destroy();
  editor = createEditor({
    preset: "blocks",
    content: build.doc(p("above"), ...blocks, p("below")),
  });
  const e = editor;
  const before = JSON.stringify(e.getJSON());
  let from = -1;
  let end = -1;
  e.tiptap.state.doc.descendants((n, pos, parent) => {
    if (of === "*" ? parent?.type.name !== "doc" : n.type.name !== of) return;
    if (from < 0 && n.textContent.startsWith(first)) from = pos;
    if (n.textContent.startsWith(last) && end < 0) end = pos + n.nodeSize;
  });
  const target = TARGETS[to];
  const tr = target && turnBlocks(e.tiptap.state, { from, to: end }, target);
  if (!tr) return "nothing";
  tr.doc.check();
  e.tiptap.view.dispatch(tr);
  const out = page(e);
  const ids: unknown[] = [];
  e.tiptap.state.doc.descendants((n) => {
    if ("id" in n.attrs) ids.push(n.attrs["id"]);
  });
  expect(new Set(ids).size).toBe(ids.length);
  e.commands.undo();
  expect(JSON.stringify(e.getJSON())).toBe(before);
  return out;
}

const row = (blocks: JSONObject[], of: string, first: string, last?: string) =>
  Object.fromEntries(Object.keys(TARGETS).map((to) => [to, turn(blocks, of, first, to, last)]));

describe("EC-BHV-37 · one kind of block turned into every other keeps its words, in one undo step", () => {
  it("a line of text", () => {
    expect(row([p("one")], "paragraph", "one")).toMatchInlineSnapshot(`
      {
        "bullets": "ul((p(one)))",
        "callout": "callout(p(one))",
        "code": "code(one)",
        "heading": "heading1(one)",
        "numbers": "ol((p(one)))",
        "quote": "quote(p(one))",
        "tasks": "tl((p(one)))",
        "text": "nothing",
        "toggle": "toggle((one) (p()))",
      }
    `);
  });
  it("a heading", () => {
    expect(
      row([node("heading", { level: 2 }, text("one"))], "heading", "one"),
    ).toMatchInlineSnapshot(`
      {
        "bullets": "ul((p(one)))",
        "callout": "callout(p(one))",
        "code": "code(one)",
        "heading": "heading1(one)",
        "numbers": "ol((p(one)))",
        "quote": "quote(p(one))",
        "tasks": "tl((p(one)))",
        "text": "p(one)",
        "toggle": "toggle((one) (p()))",
      }
    `);
  });
  it("code", () => {
    expect(row([code("a\nb")], "codeBlock", "a")).toMatchInlineSnapshot(`
      {
        "bullets": "ul((p(a/b)))",
        "callout": "callout(p(a/b))",
        "code": "nothing",
        "heading": "heading1(a/b)",
        "numbers": "ol((p(a/b)))",
        "quote": "quote(p(a/b))",
        "tasks": "tl((p(a/b)))",
        "text": "p(a/b)",
        "toggle": "toggle((a/b) (p()))",
      }
    `);
  });
  it("a bulleted item with sub-items", () => {
    const list = items("bulletList", "i1", [p("i2"), items("bulletList", "sub")], "i3");
    expect(row([list], "listItem", "i2")).toMatchInlineSnapshot(`
      {
        "bullets": "nothing",
        "callout": "ul((p(i1))) callout(p(i2) ul((p(sub)))) ul((p(i3)))",
        "code": "ul((p(i1))) code(i2) ul((p(sub)) (p(i3)))",
        "heading": "ul((p(i1))) heading1(i2) ul((p(sub)) (p(i3)))",
        "numbers": "ul((p(i1))) ol((p(i2) ul((p(sub))))) ul((p(i3)))",
        "quote": "ul((p(i1))) quote(p(i2) ul((p(sub)))) ul((p(i3)))",
        "tasks": "ul((p(i1))) tl((p(i2) ul((p(sub))))) ul((p(i3)))",
        "text": "ul((p(i1))) p(i2) ul((p(sub)) (p(i3)))",
        "toggle": "ul((p(i1))) toggle((i2) (ul((p(sub))))) ul((p(i3)))",
      }
    `);
  });
  it("a numbered item", () => {
    expect(row([items("orderedList", "n1", "n2", "n3")], "listItem", "n2")).toMatchInlineSnapshot(`
      {
        "bullets": "ol((p(n1))) ul((p(n2))) ol@2((p(n3)))",
        "callout": "ol((p(n1))) callout(p(n2)) ol@2((p(n3)))",
        "code": "ol((p(n1))) code(n2) ol@2((p(n3)))",
        "heading": "ol((p(n1))) heading1(n2) ol@2((p(n3)))",
        "numbers": "nothing",
        "quote": "ol((p(n1))) quote(p(n2)) ol@2((p(n3)))",
        "tasks": "ol((p(n1))) tl((p(n2))) ol@2((p(n3)))",
        "text": "ol((p(n1))) p(n2) ol@2((p(n3)))",
        "toggle": "ol((p(n1))) toggle((n2) (p())) ol@2((p(n3)))",
      }
    `);
  });
  it("a task", () => {
    expect(row([items("taskList", "t1", "t2")], "taskItem", "t1")).toMatchInlineSnapshot(`
      {
        "bullets": "ul((p(t1))) tl((p(t2)))",
        "callout": "callout(p(t1)) tl((p(t2)))",
        "code": "code(t1) tl((p(t2)))",
        "heading": "heading1(t1) tl((p(t2)))",
        "numbers": "ol((p(t1))) tl((p(t2)))",
        "quote": "quote(p(t1)) tl((p(t2)))",
        "tasks": "nothing",
        "text": "p(t1) tl((p(t2)))",
        "toggle": "toggle((t1) (p())) tl((p(t2)))",
      }
    `);
  });
  it("a toggle", () => {
    const block = toggle("title", p("b1"), items("bulletList", "b2"));
    expect(row([block], "toggle", "title")).toMatchInlineSnapshot(`
      {
        "bullets": "ul((p(title) p(b1) ul((p(b2)))))",
        "callout": "callout(p(title) p(b1) ul((p(b2))))",
        "code": "code(title) p(b1) ul((p(b2)))",
        "heading": "heading1(title) p(b1) ul((p(b2)))",
        "numbers": "ol((p(title) p(b1) ul((p(b2)))))",
        "quote": "quote(p(title) p(b1) ul((p(b2))))",
        "tasks": "tl((p(title) p(b1) ul((p(b2)))))",
        "text": "p(title) p(b1) ul((p(b2)))",
        "toggle": "nothing",
      }
    `);
  });
  it("a quote of several blocks", () => {
    const block = node(
      "blockquote",
      {},
      p("q1"),
      p("q2"),
      items("bulletList", "q3"),
      table("cell"),
    );
    expect(row([block], "blockquote", "q1")).toMatchInlineSnapshot(`
      {
        "bullets": "ul((p(q1)) (p(q2)) (p(q3) table(tableRow(tableCell(p(cell))))))",
        "callout": "callout(p(q1) p(q2) ul((p(q3))) table(tableRow(tableCell(p(cell)))))",
        "code": "code(q1
      q2) ul((p(q3))) table(tableRow(tableCell(p(cell))))",
        "heading": "heading1(q1) p(q2) ul((p(q3))) table(tableRow(tableCell(p(cell))))",
        "numbers": "ol((p(q1)) (p(q2)) (p(q3) table(tableRow(tableCell(p(cell))))))",
        "quote": "nothing",
        "tasks": "tl((p(q1)) (p(q2)) (p(q3) table(tableRow(tableCell(p(cell))))))",
        "text": "p(q1) p(q2) ul((p(q3))) table(tableRow(tableCell(p(cell))))",
        "toggle": "toggle((q1) (p(q2) ul((p(q3))) table(tableRow(tableCell(p(cell))))))",
      }
    `);
  });
  it("a callout", () => {
    expect(row([node("callout", {}, p("c1"), p("c2"))], "callout", "c1")).toMatchInlineSnapshot(`
      {
        "bullets": "ul((p(c1)) (p(c2)))",
        "callout": "nothing",
        "code": "code(c1
      c2)",
        "heading": "heading1(c1) p(c2)",
        "numbers": "ol((p(c1)) (p(c2)))",
        "quote": "quote(p(c1) p(c2))",
        "tasks": "tl((p(c1)) (p(c2)))",
        "text": "p(c1) p(c2)",
        "toggle": "toggle((c1) (p(c2)))",
      }
    `);
  });
  it("a table", () => {
    expect(row([table("cell")], "table", "cell")).toMatchInlineSnapshot(`
      {
        "bullets": "nothing",
        "callout": "callout(table(tableRow(tableCell(p(cell)))))",
        "code": "nothing",
        "heading": "nothing",
        "numbers": "nothing",
        "quote": "quote(table(tableRow(tableCell(p(cell)))))",
        "tasks": "nothing",
        "text": "nothing",
        "toggle": "nothing",
      }
    `);
  });
  it("several lines", () => {
    expect(row([p("one"), p("two")], "paragraph", "one", "two")).toMatchInlineSnapshot(`
      {
        "bullets": "ul((p(one)) (p(two)))",
        "callout": "callout(p(one) p(two))",
        "code": "code(one
      two)",
        "heading": "heading1(one) heading1(two)",
        "numbers": "ol((p(one)) (p(two)))",
        "quote": "quote(p(one) p(two))",
        "tasks": "tl((p(one)) (p(two)))",
        "text": "nothing",
        "toggle": "toggle((one) (p())) toggle((two) (p()))",
      }
    `);
  });
  it("several items", () => {
    const list = items("orderedList", "n1", "n2", "n3", "n4");
    expect(row([list], "listItem", "n2", "n3")).toMatchInlineSnapshot(`
      {
        "bullets": "ol((p(n1))) ul((p(n2)) (p(n3))) ol@3((p(n4)))",
        "callout": "ol((p(n1))) callout(ol@2((p(n2)) (p(n3)))) ol@4((p(n4)))",
        "code": "ol((p(n1))) code(n2
      n3) ol@3((p(n4)))",
        "heading": "ol((p(n1))) heading1(n2) heading1(n3) ol@3((p(n4)))",
        "numbers": "nothing",
        "quote": "ol((p(n1))) quote(ol@2((p(n2)) (p(n3)))) ol@4((p(n4)))",
        "tasks": "ol((p(n1))) tl((p(n2)) (p(n3))) ol@3((p(n4)))",
        "text": "ol((p(n1))) p(n2) p(n3) ol@3((p(n4)))",
        "toggle": "ol((p(n1))) toggle((n2) (p())) toggle((n3) (p())) ol@2((p(n4)))",
      }
    `);
  });
  it("a title, a list with a sub-item, a table and a line: a choice holds for all of them", () => {
    const list = items("bulletList", "dot", [p("two"), items("bulletList", "sub")]);
    const blocks = [build.h(2, text("title")), list, table("cell"), p("line")];
    expect(row(blocks, "*", "title", "line")).toMatchInlineSnapshot(`
      {
        "bullets": "ul((p(title)) (p(dot)) (p(two) ul((p(sub))) table(tableRow(tableCell(p(cell))))) (p(line)))",
        "callout": "callout(heading2(title) ul((p(dot)) (p(two) ul((p(sub))))) table(tableRow(tableCell(p(cell)))) p(line))",
        "code": "code(title
      dot
      two
      sub) table(tableRow(tableCell(p(cell)))) code(line)",
        "heading": "heading1(title) heading1(dot) heading1(two) heading1(sub) table(tableRow(tableCell(p(cell)))) heading1(line)",
        "numbers": "ol((p(title)) (p(dot)) (p(two) ul((p(sub))) table(tableRow(tableCell(p(cell))))) (p(line)))",
        "quote": "quote(heading2(title) ul((p(dot)) (p(two) ul((p(sub))))) table(tableRow(tableCell(p(cell)))) p(line))",
        "tasks": "tl((p(title)) (p(dot)) (p(two) ul((p(sub))) table(tableRow(tableCell(p(cell))))) (p(line)))",
        "text": "p(title) p(dot) p(two) p(sub) table(tableRow(tableCell(p(cell)))) p(line)",
        "toggle": "toggle((title) (p())) toggle((dot) (p())) toggle((two) (ul((p(sub))) table(tableRow(tableCell(p(cell)))))) toggle((line) (p()))",
      }
    `);
  });
});
