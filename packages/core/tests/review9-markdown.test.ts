// @vitest-environment jsdom
import { expect, it } from "vitest";
import { createContentEngine } from "../src/index.ts";

const engine = createContentEngine({ preset: "blocks", document });
function samples(md: string) {
  const doc = engine.compiled.schema.nodeFromJSON(engine.load(md, "markdown").json);
  const code: string[] = [];
  doc.descendants((node) => {
    if (node.type.name === "codeBlock") code.push(node.textContent);
  });
  return code;
}

it("EC-LSS-34 a tab indents a shell sample under a bullet without moving it into prose", () => {
  expect(samples("- ~~~sh\n\techo *log*\n\t~~~")).toEqual(["  echo *log*"]);
});

it("EC-LSS-34 a tab before a fence under a bullet leaves the Makefile recipe tab intact", () => {
  expect(samples("- Build\n\t```makefile\n\tall:\n\t\techo ok\n\t```")).toEqual([
    "all:\n\techo ok",
  ]);
});
