// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build, createContentEngine, createEditor, type JSONObject } from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks" });
const p = (text: string) => build.p(build.text(text));
const task = (...blocks: JSONObject[]) => build.node("taskItem", { checked: true }, ...blocks);
const tasks = (...items: JSONObject[]) => build.node("taskList", {}, ...items);

function shape(node: JSONObject): unknown {
  if (node["type"] === "text") return node["text"];
  const children = (node["content"] ?? []) as JSONObject[]; // as-ok: children of a loaded document
  const attrs = node["attrs"] as JSONObject | undefined; // as-ok: attributes of a loaded node
  return [
    node["type"],
    ...(node["type"] === "taskItem" ? [attrs?.["checked"]] : []),
    ...children.map(shape),
  ];
}
const read = (md: string) => engine.load(md, "markdown").json;
function check(block: JSONObject) {
  const doc = engine.load(build.doc(block, p("end"))).json;
  const { output } = engine.toMarkdown(doc);
  expect(shape(read(output)), output).toEqual(shape(doc));
}
it("EC-KEY-01 the advertised task shortcut makes a task", () => {
  const e = createEditor({ preset: "blocks", content: build.doc(p("مرحبا")) });
  try {
    e.mount(document.body.appendChild(document.createElement("div")));
    const event = new KeyboardEvent("keydown", {
      key: "(",
      code: "Digit9",
      keyCode: 57,
      ctrlKey: !e.keymap.isMac,
      metaKey: e.keymap.isMac,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    e.tiptap.view.dom.dispatchEvent(event);
    expect(e.tiptap.state.doc.firstChild?.type.name).toBe("taskList");
  } finally {
    e.destroy();
    document.body.replaceChildren();
  }
});
it("EC-LSS-35 an indented fence keeps the end sign inside the code", () => {
  const md = ":::callout\n  ```\n:::\n  ```\nb\n:::\nafter";
  expect(shape(read(md))).toEqual([
    "doc",
    ["callout", ["codeBlock", ":::"], ["paragraph", "b"]],
    ["paragraph", "after"],
  ]);
});
it("EC-LSS-36 a checked task with words in the second paragraph keeps its box", () => {
  check(tasks(task(build.p(), p("سلام")), task(p("last"))));
});
it("EC-LSS-36 a task with a code block keeps the tab of a recipe", () => {
  check(tasks(task(p("build"), build.code("makefile", "all:\n\techo hello"))));
});
it("EC-LSS-34 a table stays in a numbered item with an empty first paragraph", () => {
  const cell = (type: string, text: string) => build.node(type, {}, p(text));
  const row = (type: string) => build.node("tableRow", {}, cell(type, "اسم"), cell(type, "value"));
  const table = build.node("table", {}, row("tableHeader"), row("tableCell"));
  check(build.ol([build.p(), table], [p("last")]));
});
it("EC-LSS-36 an empty nested bullet leaves the line above it a paragraph", () => {
  check(build.ul([p("out"), build.ul([build.p(), build.code("js", "code")], [p("last")])]));
});
