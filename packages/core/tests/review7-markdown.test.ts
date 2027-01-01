// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build, createContentEngine, createEditor } from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks", document });
const p = (s: string) => build.p(build.text(s));
const read = (md: string) => engine.compiled.schema.nodeFromJSON(engine.load(md, "markdown").json);

it("EC-LSS-36 a code sample that spells the empty paragraph marker stays code", () => {
  const item = read("- ```\n  &nbsp;\n  ```").child(0).child(0);
  expect(item.lastChild?.type.name).toBe("codeBlock");
  expect(item.lastChild?.textContent).toBe("&nbsp;");
});

it("EC-LSS-35 a fence opened beside a bullet ends before the next block outside the box", () => {
  const doc = read(":::callout\n- ```\n  a\n  ```\n:::\nend\n\n```\n:::\n```");
  expect(doc.children.map((n) => [n.type.name, n.textContent])).toEqual([
    ["callout", "a"],
    ["paragraph", "end"],
    ["codeBlock", ":::"],
  ]);
});

it("EC-LSS-34 a private character in prose leaves tabs in numbered code intact", () => {
  const doc = engine.load(
    build.doc(build.ol([p("make"), build.code("makefile", "\tx")]), p("\ue009")),
  ).json;
  const { output } = engine.toMarkdown(doc);
  const back = read(output);
  expect(back.lastChild?.textContent).toBe("\ue009");
  expect(back.child(0).child(0).lastChild?.textContent).toBe("\tx");
});

it("EC-LSS-34 an indented fence sample does not end the surrounding code", () => {
  const item = read("- a\n  ```\n      ```\n  \tx\n  ```").child(0).child(0);
  expect(item.lastChild?.textContent).toBe("    ```\n\tx");
});

it("EC-LSS-36 a quote and a callout stay separate inside one item", () => {
  const quote = build.node("blockquote", {}, p("q"));
  const note = build.node("callout", {}, p("a"));
  const doc = engine.load(build.doc(build.ul([build.p(), quote, note]))).json;
  const item = read(engine.toMarkdown(doc).output).child(0).child(0);
  expect(item.children.map((n) => n.type.name)).toEqual(["paragraph", "blockquote", "callout"]);
});

it("EC-KEY-01 invoking the task shortcut by name preserves all selected words", () => {
  const e = createEditor({ preset: "blocks", content: build.doc(p("a"), p("سلام")) });
  const el = document.createElement("div");
  document.body.append(el);
  try {
    e.mount(el);
    e.selection.set(1, 8);
    e.tiptap.commands.keyboardShortcut("Mod-Shift-9");
    expect(e.tiptap.state.doc.textContent).toBe("aسلام");
    expect(e.tiptap.state.doc.firstChild?.type.name).toBe("taskList");
  } finally {
    e.destroy();
    el.remove();
  }
});
