// @vitest-environment node
import { expect, it } from "vitest";

// Outside the test: the first import compiles every source file, and that is not what is measured.
const had = typeof HTMLElement;
const mod = await import("../src/index.ts");

it("a server can import the package: the class is there, nothing is registered and nothing throws", async () => {
  expect(had).toBe("undefined");
  expect(mod.SatrainEditorElement.formAssociated).toBe(true);
  expect(() => mod.defineSatrainElement("note-editor")).not.toThrow();
});
