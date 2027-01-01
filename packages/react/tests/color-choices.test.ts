import { createEditor, type SatrainEditor } from "@satrain/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyCellColor, cellColorEntry } from "../src/tables/colors.ts";
import { backgroundOf, COLOR_TOKENS, offeredColors, TEXT_COLORS } from "../src/ui/color-tokens.ts";
import { swatchLines } from "../src/ui/menu-rows.ts";

describe("EC-MRK-15 · the host's own colors (`ui.colors`)", () => {
  let editor: SatrainEditor;
  beforeEach(() => {
    editor = createEditor({ preset: "blocks" });
  });
  afterEach(() => editor.destroy());
  const own = {
    add: [{ value: "#0F766E", label: "Brand" }],
    remove: ["magenta"],
  } as const;

  it("come after the built-in ones, and what is taken away is gone", () => {
    const values = offeredColors(editor, own, "default").map((c) => c.value);
    expect(values).toEqual([...COLOR_TOKENS.filter((c) => c !== "magenta"), "#0f766e"]);
    expect(offeredColors(editor, own, "default").at(-1)?.label).toBe("Brand");
    expect(offeredColors(editor, undefined, "default", TEXT_COLORS).map((c) => c.value)).toEqual(
      TEXT_COLORS,
    );
  });

  it("a color that is not offered still shows while it is the current one", () => {
    expect(offeredColors(editor, own, "magenta").map((c) => c.value)).toContain("magenta");
    expect(offeredColors(editor, own, "#123456").map((c) => c.value)).not.toContain("#123456");
  });

  it("what is no color is left out", () => {
    const bad = { add: [{ value: "#zzz", label: "Bad" }] } as const;
    expect(offeredColors(editor, bad, "default")).toHaveLength(COLOR_TOKENS.length);
  });

  it("go on a cell as they are", () => {
    editor.setContent({
      type: "doc",
      content: [
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [{ type: "tableCell", content: [{ type: "paragraph" }] }],
            },
          ],
        },
      ],
    });
    editor.tiptap.commands.setTextSelection(4);
    expect(applyCellColor(editor, "bg:#0f766e")).toBe(true);
    expect(JSON.stringify(editor.getJSON())).toContain('"background":"#0f766e"');
    const entry = cellColorEntry(editor, "#0f766e", own);
    const checked = "kind" in entry && entry.kind === "swatches" && entry.swatches;
    expect(checked && checked.filter((s) => s.checked).map((s) => s.label)).toEqual(["Brand"]);
    expect([backgroundOf("default"), backgroundOf("teal")]).toEqual([null, "teal-bg"]);
  });
});

it("EC-MRK-16 · up and down go through the lines of the colors, seven to a line", () => {
  const row = Array.from({ length: 13 }, (_, i) => i + 2);
  expect(swatchLines([row, [20]])).toEqual([row.slice(0, 7), row.slice(7), [20]]);
  expect(swatchLines([[]])).toEqual([]);
});
