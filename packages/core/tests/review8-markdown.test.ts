// @vitest-environment jsdom
import { expect, it } from "vitest";
import { build, createContentEngine } from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks", document });
const read = (md: string) => engine.compiled.schema.nodeFromJSON(engine.load(md, "markdown").json);

it.each([
  ["an indented sample", "    ~~~", "~~~"],
  ["a tab after the bullet", "-\t~~~\n\tx\n\t~~~", "x"],
])("EC-LSS-35 a box with %s ends before the next code block", (_kind, body, sample) => {
  const doc = read(`:::callout\n${body}\n:::\nend\n\n~~~\n:::\n~~~`);
  expect(doc.children.map((n) => [n.type.name, n.textContent])).toEqual([
    ["callout", sample],
    ["paragraph", "end"],
    ["codeBlock", ":::"],
  ]);
});

it("EC-LSS-34 a tab after the list marker leaves the recipe tab intact", () => {
  const item = read("-\t~~~\n\t\techo\n\t~~~").child(0).child(0);
  expect(item.lastChild?.textContent).toBe("\techo");
});

it("EC-LSS-36 a divider under the title of a checked task stays a divider", () => {
  const task = build.node(
    "taskItem",
    { checked: true },
    build.p(build.text("ship")),
    build.node("divider", {}),
  );
  const doc = engine.load(build.doc(build.node("taskList", {}, task))).json;
  const { output, report } = engine.toMarkdown(doc);
  expect(report.losses).toEqual([]);
  const item = read(output).child(0).child(0);
  expect([item.attrs["checked"], item.textContent, item.lastChild?.type.name]).toEqual([
    true,
    "ship",
    "divider",
  ]);
});

it("EC-LSS-34 a nested number followed by a child bullet is more than one line", () => {
  const item = read("- 1. a\n     - b").child(0).child(0);
  expect(item.lastChild?.type.name).toBe("orderedList");
  expect(item.lastChild?.firstChild?.lastChild?.type.name).toBe("bulletList");
});

it("EC-LSS-34 a fence under one nested number keeps shell wildcards", () => {
  const doc = read("- 1. run\n     ~~~sh\n     echo *log*\n     ~~~");
  const samples: string[] = [];
  doc.descendants((node) => {
    if (node.type.name === "codeBlock") samples.push(node.textContent);
  });
  expect(samples).toEqual(["echo *log*"]);
});
