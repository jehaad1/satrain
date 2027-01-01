// @vitest-environment jsdom
import fc from "fast-check";
import { describe, it } from "vitest";
import { nothingIsLost, type Op, op } from "./letters.ts";

const RUNS = Number(process.env["SATRAIN_FUZZ_RUNS"] ?? 0) || 8;
// (With fewer runs than were asked for it is red, and not green after the ones there was time for.)
const options = { numRuns: RUNS, interruptAfterTimeLimit: 200_000, markInterruptAsFailure: true };
const [ADA, BOB, CEM] = [0, 1, 2];
const steps = (some: fc.Arbitrary<Op>): fc.Arbitrary<Op[]> =>
  fc.array(some, { minLength: 4, maxLength: 24 });

describe("EC-SYN-47 · no letter is lost", () => {
  it("whatever others do with the block it was written in", { timeout: 240_000 }, async () => {
    await fc.assert(fc.asyncProperty(steps(op), nothingIsLost), options);
  });
  it("EC-SYN-104 when two people move a line, and one of them again while its writer brings words into it", {
    timeout: 60_000,
  }, async () => {
    // Found at random. It needs the right moment, which these steps had about once in sixteen times.
    const ops: readonly Op[] = [
      { who: BOB, kind: "move", at: 0, to: 6 },
      { who: BOB, kind: "join", at: 51, to: 26 },
      { who: ADA, kind: "convert", at: 0, to: 8 },
      { who: CEM, kind: "type", at: 17, to: 40 },
      { who: CEM, kind: "move", at: 18, to: 36 },
      { who: ADA, kind: "move", at: 3, to: 39 },
      { who: ADA, kind: "wait", at: 0, to: 0 },
      { who: ADA, kind: "move", at: 24, to: 22 },
      { who: CEM, kind: "move", at: 20, to: 30 },
      { who: ADA, kind: "leave", at: 0, to: 0 },
    ];
    for (let i = 0; i < 16; i++) await nothingIsLost(ops);
  });
  it("EC-SYN-105 when its writer moves the line into a list that somebody else makes lines of, and leaves", {
    timeout: 20_000,
  }, async () => {
    await nothingIsLost([
      { who: CEM, kind: "move", at: 5, to: 0 },
      { who: CEM, kind: "join", at: 34, to: 0 },
      { who: ADA, kind: "type", at: 41, to: 0 },
      { who: BOB, kind: "cut", at: 0, to: 0 },
      { who: CEM, kind: "leave", at: 0, to: 0 },
      { who: BOB, kind: "convert", at: 44, to: 0 },
    ]);
  });
  it("EC-SYN-108 when two copies of its line were made one, and the line is moved before that is heard", {
    timeout: 60_000,
  }, async () => {
    // (About one in seven times somebody joins the two just before the other one moves the line that stays.)
    const ops: readonly Op[] = [
      { who: ADA, kind: "join", at: 39, to: 0 },
      { who: ADA, kind: "join", at: 41, to: 0 },
      { who: ADA, kind: "type", at: 40, to: 12 },
      { who: BOB, kind: "move", at: 4, to: 5 },
      { who: CEM, kind: "wait", at: 0, to: 0 },
      { who: BOB, kind: "join", at: 34, to: 0 },
      { who: CEM, kind: "cut", at: 0, to: 0 },
    ];
    for (let i = 0; i < 40; i++) await nothingIsLost(ops);
  });
  it("also when its writer leaves", { timeout: 240_000 }, async () => {
    const leave = fc.record({
      who: fc.nat({ max: 2 }),
      kind: fc.constant<Op["kind"]>("leave"),
      at: fc.nat({ max: 60 }),
      to: fc.nat({ max: 60 }),
    });
    const orLeave = fc.oneof({ arbitrary: op, weight: 9 }, { arbitrary: leave, weight: 1 });
    await fc.assert(fc.asyncProperty(steps(orLeave), nothingIsLost), options);
  });
});
