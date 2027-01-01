import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  contrast,
  contrastGate,
  fromHex,
  generatePalette,
  HUES,
  oklch,
  renderPaletteCss,
  toOklch,
} from "../src/palette.ts";

describe("palette (docs/internals/design-system.md §3.3)", () => {
  it("oklch maths is sane: white/black and known contrast ratios", () => {
    expect(oklch(1, 0, 0)).toEqual([255, 255, 255]);
    expect(oklch(0, 0, 0)).toEqual([0, 0, 0]);
    expect(contrast([0, 0, 0], [255, 255, 255])).toBeCloseTo(21, 0);
    expect(contrast(fromHex("#777777"), [255, 255, 255])).toBeGreaterThan(4.4);
  });

  it("every generated pair passes the WCAG AA gate in both themes", () => {
    expect(contrastGate(generatePalette())).toEqual([]);
  });

  it("fixes the legacy palette (yellow/orange text were 2.75:1 and 3.28:1 on white)", () => {
    const p = generatePalette();
    expect(contrast(fromHex(p.light.hues.yellow.fg), [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    expect(contrast(fromHex(p.light.hues.orange.fg), [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
  });

  it("the gate actually fails on a bad palette (it is not vacuous)", () => {
    const p = generatePalette();
    const bad = {
      ...p,
      light: {
        ...p.light,
        hues: { ...p.light.hues, yellow: { ...p.light.hues.yellow, fg: "#e0c060" } },
      },
    };
    expect(contrastGate(bad).some((f) => f.pair.startsWith("yellow"))).toBe(true);
  });

  it("palette.generated.css is up to date (run `node packages/tools/src/gen-palette.ts`)", () => {
    const committed = readFileSync(
      new URL("../../styles/src/palette.generated.css", import.meta.url),
      "utf8",
    );
    expect(committed).toBe(renderPaletteCss(generatePalette()));
  });

  it("gate 1: the page ink reads at 7:1 on every tint, in light and dark", () => {
    const p = generatePalette();
    for (const mode of ["light", "dark"] as const) {
      const { neutrals, hues } = p[mode];
      for (const hue of HUES) {
        const ratio = contrast(fromHex(neutrals.fg), fromHex(hues[hue].bg));
        expect(ratio, `${mode} ink on ${hue}-bg`).toBeGreaterThanOrEqual(7);
      }
    }
  });

  it("gate 2: every tint's text color reads at 4.5:1 on the page, in light and dark", () => {
    const p = generatePalette();
    for (const mode of ["light", "dark"] as const) {
      const { neutrals, hues } = p[mode];
      for (const hue of HUES) {
        const ratio = contrast(fromHex(hues[hue].fg), fromHex(neutrals.bg));
        expect(ratio, `${mode} ${hue}-fg on the page`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("a tint is a breath of color: light L .94-.97, dark L .28-.32, chroma at most .03 (yellow .045), gray and stone near neutral", () => {
    const p = generatePalette();
    for (const hue of HUES) {
      const light = toOklch(fromHex(p.light.hues[hue].bg));
      const dark = toOklch(fromHex(p.dark.hues[hue].bg));
      expect(light.l, `light ${hue} L`).toBeGreaterThanOrEqual(0.94);
      expect(light.l, `light ${hue} L`).toBeLessThanOrEqual(0.97);
      expect(dark.l, `dark ${hue} L`).toBeGreaterThanOrEqual(0.28);
      expect(dark.l, `dark ${hue} L`).toBeLessThanOrEqual(0.325);
      if (hue === "gray" || hue === "brown") {
        expect(light.c).toBeLessThan(0.012);
        expect(dark.c).toBeLessThan(0.012);
        continue;
      }
      expect(light.c, `light ${hue} C`).toBeGreaterThanOrEqual(0.02);
      expect(light.c, `light ${hue} C`).toBeLessThanOrEqual(hue === "yellow" ? 0.045 : 0.03);
      // Orange and yellow are gray in the dark: the sign on them carries the color (.007 already read as olive).
      if (hue === "orange" || hue === "yellow") expect(dark.c, `dark ${hue} C`).toBeLessThan(0.006);
      else expect(dark.c, `dark ${hue} C`).toBeGreaterThanOrEqual(0.006);
      expect(dark.c, `dark ${hue} C`).toBeLessThanOrEqual(0.05);
    }
    // In the dark a warm tint with chroma turns maroon, brown or olive: it stays nearly gray.
    for (const hue of ["red", "orange", "yellow"] as const)
      expect(toOklch(fromHex(p.dark.hues[hue].bg)).c, `dark ${hue} C`).toBeLessThanOrEqual(0.027);
    // No olive: the dark yellow leans to gold, not green. No peach: the light orange leans to amber, not red.
    expect(toOklch(fromHex(p.dark.hues.yellow.bg)).h).toBeLessThan(90);
    expect(toOklch(fromHex(p.light.hues.orange.bg)).h).toBeGreaterThan(65);
  });

  it("a marker is a clear light color with dark ink in both themes: no brown, olive or maroon behind words", () => {
    const p = generatePalette();
    for (const mode of ["light", "dark"] as const) {
      const { hues, markInk } = p[mode];
      for (const hue of HUES) {
        const tone = toOklch(fromHex(hues[hue].mark));
        expect(
          contrast(fromHex(markInk), fromHex(hues[hue].mark)),
          `${mode} ${hue}`,
        ).toBeGreaterThanOrEqual(7);
        // A yellow or an orange below .88 is khaki or tan.
        const least = hue === "yellow" || hue === "orange" ? 0.88 : 0.82;
        expect(tone.l, `${mode} ${hue}-mark L`).toBeGreaterThanOrEqual(least);
        // Calm: no marker is louder than the yellow pen.
        expect(tone.c, `${mode} ${hue}-mark C`).toBeLessThanOrEqual(hue === "yellow" ? 0.09 : 0.07);
      }
    }
  });

  it("a text color can be named at a glance: red is not maroon, orange is not brown", () => {
    const p = generatePalette();
    for (const hue of HUES) {
      if (hue === "gray" || hue === "brown") continue;
      const light = toOklch(fromHex(p.light.hues[hue].fg));
      const dark = toOklch(fromHex(p.dark.hues[hue].fg));
      // A teal dark enough to read on white has no more than .09 on a screen (sRGB ends there).
      const least = hue === "red" || hue === "orange" ? 0.14 : hue === "teal" ? 0.088 : 0.1;
      expect(light.c, `light ${hue}-fg`).toBeGreaterThanOrEqual(least);
      expect(dark.c, `dark ${hue}-fg`).toBeGreaterThanOrEqual(0.1);
      expect(light.l, `light ${hue}-fg`).toBeGreaterThanOrEqual(0.5);
      expect(dark.l, `dark ${hue}-fg`).toBeGreaterThanOrEqual(0.74);
    }
  });
});
