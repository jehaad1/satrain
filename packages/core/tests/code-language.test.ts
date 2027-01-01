import { expect, it } from "vitest";
import { codeTokens } from "../src/features/code-block/grammar.ts";

it("EC-SEC-26 code with a language that is no text has no colors", () => {
  expect(codeTokens("let a = 1;", "js").length).toBeGreaterThan(0);
  for (const language of [true, 5, [1, 2], {}])
    expect(codeTokens("let a = 1;", language as unknown as string)).toEqual([]); // as-ok: what a shared page can bring
});
