// @vitest-environment jsdom
import { describe, it } from "vitest";
import { nothingIsLost, type Op } from "./letters.ts";

/**
 * What the random test (`letters-fuzz.test.ts`) has found. Who gets which number is chance, and so is who hears of what
 * first: each is done several times over.
 */
const TIMES = Number(process.env["SATRAIN_FOUND_TIMES"] ?? 0) || 8;
const FOUND: Readonly<
  Record<string, readonly (readonly [who: number, kind: Op["kind"], at: number, to: number])[]>
> = {
  "a repair copied the letters, then somebody converts the list": [
    [1, "cut", 0, 36],
    [0, "type", 0, 28],
    [2, "type", 52, 0],
    [0, "move", 21, 47],
    [0, "split", 28, 0],
    [2, "join", 17, 19],
    [1, "move", 3, 59],
    [0, "type", 2, 23],
    [2, "convert", 60, 58],
    [1, "convert", 33, 34],
    [0, "join", 30, 60],
    [1, "convert", 2, 4],
    [1, "type", 60, 59],
  ],
  "found 1 January, batch 13": [
    [1, "type", 33, 0],
    [1, "move", 12, 0],
    [0, "type", 0, 23],
    [0, "join", 5, 0],
    [0, "wait", 35, 5],
    [2, "move", 43, 5],
    [0, "join", 6, 0],
    [1, "move", 5, 25],
    [0, "type", 31, 5],
    [1, "move", 60, 51],
    [1, "wait", 36, 48],
    [2, "type", 11, 42],
    [1, "back", 36, 0],
  ],
  "found 1 January, batch 3": [
    [0, "type", 5, 0],
    [0, "wait", 0, 0],
    [1, "convert", 5, 0],
    [0, "join", 26, 0],
    [0, "wait", 0, 34],
    [0, "move", 47, 29],
    [1, "split", 14, 53],
    [0, "type", 40, 27],
    [1, "join", 26, 35],
    [0, "type", 6, 15],
  ],
  "found 1 January, batch 25": [
    [0, "split", 8, 0],
    [1, "type", 8, 0],
    [0, "join", 22, 0],
    [0, "type", 0, 0],
    [0, "type", 0, 0],
    [0, "type", 0, 0],
    [0, "type", 0, 0],
  ],
  "found 1 January, batch 28": [
    [2, "cut", 0, 0],
    [2, "move", 34, 0],
    [0, "type", 13, 0],
    [1, "type", 48, 0],
    [0, "leave", 0, 0],
    [0, "type", 0, 0],
    [0, "type", 0, 0],
    [0, "move", 6, 21],
    [2, "back", 30, 4],
  ],
  "found 1 January, batch 32": [
    [1, "move", 5, 0],
    [1, "cut", 0, 0],
    [2, "type", 47, 0],
    [0, "type", 0, 0],
    [0, "type", 26, 0],
    [0, "leave", 0, 0],
    [0, "type", 0, 0],
  ],
  "found 1 January, batch 47": [
    [1, "cut", 0, 0],
    [0, "join", 38, 0],
    [1, "type", 10, 0],
    [1, "move", 53, 0],
    [1, "join", 38, 0],
    [0, "leave", 0, 0],
  ],
  "final round, batch 20: two copies of a line, and one of them is broken in two": [
    [0, "join", 4, 2],
    [2, "move", 25, 23],
    [0, "wait", 0, 41],
    [2, "split", 46, 17],
    [2, "convert", 47, 47],
    [2, "type", 4, 37],
    [2, "move", 10, 7],
    [2, "wait", 36, 51],
    [0, "wait", 50, 51],
    [2, "back", 51, 30],
    [0, "type", 20, 3],
    [1, "cut", 25, 2],
    [1, "cut", 51, 29],
    [1, "wait", 5, 3],
    [0, "back", 32, 13],
    [2, "move", 11, 49],
  ],
  "final round, batch 7: a line joined into an item that somebody else converts": [
    [2, "convert", 5, 0],
    [2, "move", 8, 25],
    [2, "join", 10, 0],
    [2, "join", 5, 0],
    [0, "cut", 0, 0],
    [0, "type", 33, 0],
    [1, "move", 12, 24],
    [0, "convert", 10, 47],
    [1, "wait", 43, 46],
    [1, "back", 21, 18],
    [2, "leave", 14, 44],
    [1, "type", 22, 52],
  ],
};

describe("EC-SYN-47 · the cases in which a letter was lost once", () => {
  for (const [name, steps] of Object.entries(FOUND))
    it(name, { timeout: 120_000 }, async () => {
      for (let i = 0; i < TIMES; i++)
        await nothingIsLost(steps.map(([who, kind, at, to]) => ({ who, kind, at, to })));
    });
});
