import { build, type JSONObject } from "@satrain/core";
import { describe, expect, it } from "vitest";
import { tableToCsv } from "../src/csv.ts";

describe("EC-SEC-18 the CSV of a table holds text", () => {
  for (const sign of ["=", "+", "-", "@", "＝", "＋", "－", "＠"])
    it(`a cell that begins with ${sign}`, () => {
      const cell = { type: "tableCell", content: [build.p(build.text(`${sign}a1`))] };
      const table = { type: "table", content: [{ type: "tableRow", content: [cell] }] };
      const file = tableToCsv(table as unknown as JSONObject); // as-ok: a table by hand
      expect(file).toBe(`'${sign}a1\r\n`);
    });
});
