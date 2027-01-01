// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build, createContentEngine, createEditor } from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks", document });
const read = (html: string) => engine.compiled.schema.nodeFromJSON(engine.load(html, "html").json);

it("EC-PST-03 a task label stays with its description when importing HTML", () => {
  const doc = read(
    "<ul><li><label><input type=checkbox checked>اسم</label><div>more</div></li></ul>",
  );
  expect(doc.textContent).toBe("اسمmore");
  expect(doc.child(0).child(0).attrs["checked"]).toBe(true);
});

it("EC-PST-03 a checkbox type is case insensitive", () => {
  const doc = read("<ul><li><input type=CHECKBOX checked>س</li></ul>");
  expect(doc.child(0).type.name).toBe("taskList");
  expect(doc.child(0).child(0).attrs["checked"]).toBe(true);
});

it("EC-PST-32 a pasted sublist after the closing item tag keeps its words", () => {
  const e = createEditor({ preset: "blocks", content: build.doc(build.p()) });
  const el = document.createElement("div");
  document.body.append(el);
  try {
    e.mount(el);
    e.clipboard.paste({
      html: "<ul><li><input type=checkbox checked>1</li><ul><li>nested</li></ul><li>2</li></ul>",
    });
    expect(e.tiptap.state.doc.textContent).toBe("1nested2");
  } finally {
    e.destroy();
    el.remove();
  }
});
