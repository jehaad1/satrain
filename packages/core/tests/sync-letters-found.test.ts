// @vitest-environment jsdom
import { describe, it } from "vitest";
import { nothingIsLost, type Op } from "./sync-letters.ts";

/** What the random test (`sync-letters-fuzz.test.ts`) has found: a letter was gone, or there twice, or two pages. */
const FOUND: readonly (readonly (readonly [
  who: number,
  kind: Op["kind"],
  at: number,
  to: number,
])[])[] = [
  [
    [1, "type", 0, 0],
    [1, "move", 0, 26],
    [0, "split", 0, 0],
    [0, "type", 0, 0],
    [0, "split", 0, 0],
    [0, "type", 0, 0],
  ],
  [
    [0, "type", 18, 0],
    [1, "move", 55, 4],
    [0, "type", 41, 0],
    [1, "join", 33, 0],
    [0, "split", 0, 0],
  ],
  [
    [0, "type", 1, 0],
    [0, "join", 1, 0],
    [1, "move", 8, 0],
    [0, "type", 0, 0],
    [0, "move", 0, 0],
    [0, "split", 0, 0],
    [0, "move", 0, 0],
  ],
  [
    [0, "move", 0, 26],
    [1, "split", 0, 0],
    [0, "type", 0, 0],
    [0, "move", 22, 0],
    [0, "split", 0, 0],
    [0, "split", 0, 0],
  ],
  [
    [1, "move", 19, 37],
    [0, "cut", 0, 0],
    [0, "split", 12, 1],
    [0, "wait", 0, 0],
    [1, "type", 2, 2],
    [0, "type", 0, 0],
    [0, "move", 0, 0],
    [0, "split", 0, 0],
    [0, "move", 0, 0],
  ],
  [
    [0, "join", 20, 0],
    [0, "wait", 0, 0],
    [1, "join", 49, 0],
    [0, "split", 31, 0],
    [0, "type", 0, 4],
    [0, "split", 1, 1],
  ],
  [
    [1, "move", 0, 47],
    [1, "move", 50, 0],
    [0, "move", 0, 0],
    [0, "type", 0, 0],
    [0, "move", 0, 0],
    [0, "split", 0, 0],
  ],
  [
    [0, "type", 8, 0],
    [0, "move", 1, 0],
    [0, "type", 0, 0],
    [1, "join", 8, 0],
    [0, "split", 0, 0],
  ],
  [
    [2, "type", 0, 0],
    [0, "move", 0, 19],
    [1, "convert", 40, 0],
    [2, "move", 12, 0],
    [0, "move", 0, 0],
    [0, "move", 0, 0],
  ],
  [
    [0, "convert", 53, 0],
    [0, "type", 18, 0],
    [0, "wait", 0, 0],
    [0, "join", 32, 0],
    [1, "join", 33, 0],
    [0, "type", 0, 0],
    [0, "move", 0, 0],
  ],
  [
    [2, "convert", 25, 0],
    [2, "join", 26, 0],
    [0, "join", 8, 0],
    [2, "cut", 0, 0],
    [2, "move", 32, 0],
    [0, "wait", 0, 0],
    [0, "back", 0, 0],
    [0, "type", 1, 0],
    [0, "type", 46, 7],
    [2, "join", 7, 0],
  ],
  [
    [0, "type", 33, 18],
    [2, "move", 26, 50],
    [2, "type", 8, 0],
    [2, "join", 2, 0],
    [0, "type", 0, 0],
    [0, "move", 0, 0],
    [0, "split", 0, 0],
    [0, "split", 0, 0],
  ],
];

describe("EC-SYN-47 · the cases in which a letter was lost once (steps)", () => {
  FOUND.forEach((steps, i) => {
    it(`case ${i + 1}`, async () => {
      await nothingIsLost(steps.map(([who, kind, at, to]) => ({ who, kind, at, to })));
    });
  });
});
