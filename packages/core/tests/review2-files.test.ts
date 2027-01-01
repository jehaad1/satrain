// Honest files that are taken.
import { describe, expect, it } from "vitest";
import { isActiveSvg } from "../src/uploads/sniff.ts";

const svg = (inside: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" xmlns:sodipodi="http://sodipodi.sourceforge.net/DTD/sodipodi-0.dtd" viewBox="0 0 9 9">${inside}<path d="M0 0h9v9z"/></svg>`;

describe("EC-MED-08 a drawing without anything active is taken", () => {
  it("as a drawing program saves it", () => {
    for (const setting of ["object-paths", "object-nodes"])
      expect(
        isActiveSvg(svg(`<sodipodi:namedview id="base" inkscape:${setting}="true"/>`)),
        setting,
      ).toBe(false);
  });
  it("with words that only look like an address", () => {
    expect(isActiveSvg(svg("<text>Java script: first lesson</text>"))).toBe(false);
  });
});
