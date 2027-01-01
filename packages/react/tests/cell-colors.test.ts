import { createEditor } from "@satrain/core";
import { expect, it } from "vitest";
import { cellColorEntry } from "../src/tables/colors.ts";

const offered = (current: string | null): string[] => {
  const editor = createEditor({ preset: "blocks" });
  const entry = cellColorEntry(editor, current);
  editor.destroy();
  return entry.kind === "swatches" ? entry.swatches.map((s) => s.id) : [];
};

it("cell colors offer no brown, and a cell that has it still shows it", () => {
  expect(offered(null)).toContain("bg:gray");
  expect(offered(null)).not.toContain("bg:brown");
  expect(offered("blue-bg")).not.toContain("bg:brown");
  expect(offered("brown-bg").at(-1)).toBe("bg:brown");
  expect(offered("#aabbcc")).toEqual(offered(null));
});
