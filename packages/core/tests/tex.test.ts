// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderTex } from "../src/features/math/tex.ts";

const draw = (tex: string, display = true): string | null => {
  const el = document.createElement("div");
  if (!renderTex(tex, display, el)) return null;
  el.querySelector("annotation")?.remove();
  return el.querySelector("semantics > mrow")?.innerHTML.replace(/ xmlns="[^"]*"/g, "") ?? "";
};

describe("equations drawn as MathML", () => {
  it.each([
    ["a+b", "<mi>a</mi><mo>+</mo><mi>b</mi>"],
    ["x^2_1", "<msubsup><mi>x</mi><mn>1</mn><mn>2</mn></msubsup>"],
    [
      "f'(x)",
      '<msup><mi>f</mi><mo>′</mo></msup><mo stretchy="false">(</mo><mi>x</mi><mo stretchy="false">)</mo>',
    ],
    ["\\sqrt[3]{x}", "<mroot><mi>x</mi><mn>3</mn></mroot>"],
    ["3.57", "<mn>3.57</mn>"],
    ["1,000", "<mn>1,000</mn>"],
    ["\\alpha \\le \\Omega", '<mi>α</mi><mo>≤</mo><mi mathvariant="normal">Ω</mi>'],
    ["\\mathbb{R}", '<mi mathvariant="normal">ℝ</mi>'],
    ["\\text{if } x", "<mtext>if&nbsp;</mtext><mi>x</mi>"],
    ["\\text{سرعة}", "<mtext>سرعة</mtext>"],
  ])("%s", (tex, html) => {
    expect(draw(tex)).toBe(html);
  });
  it("one digit is one argument, as TeX reads it", () => {
    expect(draw("\\frac12")).toBe("<mfrac><mn>1</mn><mn>2</mn></mfrac>");
    expect(draw("x^23")).toBe("<msup><mi>x</mi><mn>2</mn></msup><mn>3</mn>");
  });
  it("limits stand under and over in a formula of its own, beside in a line", () => {
    expect(draw("\\sum_{i=1}^n i")).toContain("<munderover>");
    expect(draw("\\sum_{i=1}^n i", false)).toContain("<msubsup>");
    expect(draw("\\int_0^1 x")).toContain("<msubsup>");
    expect(draw("\\lim_{x\\to0} x")).toContain("<munder>");
  });
  it("fences, matrices, cases and aligned lines", () => {
    expect(draw("\\left( \\frac{a}{b} \\right]")).toContain(
      'form="postfix" stretchy="true">]</mo>',
    );
    const m = draw("\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}") ?? "";
    expect(m.match(/<mtr>/g)).toHaveLength(2);
    expect(m.match(/<mtd>/g)).toHaveLength(4);
    expect(draw("f = \\begin{cases} 1 & x > 0 \\\\ 0 \\end{cases}")).toContain("{</mo>");
    expect(draw("\\begin{aligned} a &= b \\\\ &= c \\end{aligned}")).toContain("text-align:right");
  });
  it.each([
    "\\nosuch",
    "x + \\",
    "{a",
    "a}",
    "\\frac{a}",
    "\\left( a",
    "x^",
    "a & b",
    "x^1^2",
    "\\begin{pmatrix} 1",
    "{".repeat(500),
  ])("refuses %s, and draws nothing", (tex) => {
    const el = document.createElement("div");
    el.textContent = "before";
    expect(renderTex(tex, true, el)).toBe(false);
    expect(el.textContent).toBe("before");
  });
  it("writes text, never markup", () => {
    const el = document.createElement("div");
    expect(renderTex("\\text{<img src=x onerror=alert(1)>}", true, el)).toBe(true);
    expect(el.querySelector("img")).toBeNull();
  });
});
