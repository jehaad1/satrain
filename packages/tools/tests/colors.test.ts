import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { contrast, fromHex, generatePalette, HUES } from "../src/palette.ts";

const read = (path: string): string =>
  readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const missing = (text: string, needle: (hue: string) => string): readonly string[] =>
  HUES.filter((hue) => !text.includes(needle(hue)));

describe("EC-MRK-14 · every color is known everywhere", () => {
  it("has its rules for words, blocks, markers, boxes and options", () => {
    const text = read("styles/src/text-styles.css");
    expect(missing(text, (h) => `:where(.satrain-prose) [data-color="${h}"]`)).toEqual([]);
    expect(missing(text, (h) => `[data-bg="${h}-bg"]:not([data-color])`)).toEqual([]);
    expect(missing(text, (h) => `mark[data-color="${h}"]`)).toEqual([]);
    const boxes = read("styles/src/blocks.css");
    expect(missing(boxes, (h) => `[data-variant="custom"][data-color="${h}"]`)).toEqual([]);
    const cells = read("styles/src/database-cells.css");
    expect(missing(cells, (h) => `[data-tint="${h}"]`)).toEqual([]);
  });

  it("is accepted in a document, offered in the menus and written to Word", () => {
    expect(missing(read("core/src/schema/attrs.ts"), (h) => `  "${h}",`)).toEqual([]);
    // Old documents may hold the stone gray; nobody is offered it.
    const offered = missing(read("react/src/ui/color-tokens.ts"), (h) => `  "${h}",`);
    expect(offered).toEqual(["brown"]);
    const options = read("database/src/ui/field-editor-options.tsx");
    expect(missing(options, (h) => `  "${h}",`)).toEqual(["brown"]);
    const light = generatePalette().light.hues;
    const word = read("export/src/docx/colors.ts");
    const print = (hex: string): string => `"${hex.slice(1).toUpperCase()}"`;
    for (const hue of HUES)
      expect(word).toContain(`  ${hue}: [${print(light[hue].fg)}, ${print(light[hue].bg)}],`);
  });

  it("has a name in every language, and no two colors share one", () => {
    const files = readdirSync(new URL("../../locales/src/messages", import.meta.url));
    expect(files.length).toBeGreaterThanOrEqual(38);
    for (const file of files) {
      const words = JSON.parse(read(`locales/src/messages/${file}`)) as Record<string, string>; // as-ok: checked below
      const names = HUES.map((h) => words[`color.${h}`] ?? "");
      expect(names, file).not.toContain("");
      expect(new Set(names).size, file).toBe(HUES.length);
      expect(
        HUES.map((h) => words[`database.color.${h}`]),
        file,
      ).toEqual(names);
    }
  });

  it("stands out as a bar or a line: 3:1 on a light and on a dark page", () => {
    const css = read("styles/src/database-cells.css");
    const palette = generatePalette();
    for (const hue of HUES) {
      const solid = new RegExp(`--satrain-db-solid-${hue}: (#[0-9a-f]{6});`).exec(css)?.[1] ?? "";
      for (const page of [palette.light.neutrals.bg, palette.dark.neutrals.bg])
        expect(contrast(fromHex(solid), fromHex(page)), hue).toBeGreaterThanOrEqual(3);
    }
  });
});
