// @vitest-environment jsdom
import fc from "fast-check";
import { describe, it } from "vitest";
import { nothingIsLost, op } from "./sync-letters.ts";

const RUNS = Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 0) || 30;

describe("EC-SYN-47 · no letter is lost (steps)", () => {
  it("whatever others do with the block, also when its writer leaves", {
    timeout: 240_000,
  }, async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(op, { minLength: 4, maxLength: 24 }), nothingIsLost),
      { numRuns: RUNS, interruptAfterTimeLimit: 200_000, markInterruptAsFailure: true },
    );
  });
});
