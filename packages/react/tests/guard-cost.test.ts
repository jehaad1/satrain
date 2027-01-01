import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "../../styles/src/guard.css"), "utf8").replace(
  /\/\*[\s\S]*?\*\//g,
  "",
);

// Chromium restyles everything under an element whose class changes when a placeholder is asked for by the name of a
// class: 80 ms at every focus, drag and theme change of a page with 5,000 blocks.
it("EC-PERF-30 the guard never asks for a placeholder behind [class*=…]", () => {
  const rules = css.split(/\n(?=html)/).filter((rule) => rule.includes("::placeholder"));
  expect(rules).toHaveLength(1);
  expect(rules[0]).not.toContain("[class");
});
