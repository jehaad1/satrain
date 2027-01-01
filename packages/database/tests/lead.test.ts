import { describe, expect, it } from "vitest";
import { gridSizes, leadFor } from "../src/ui/table/layout.ts";

describe("EC-DBX-130 the number of a row is never cut", () => {
  it("the leading cell grows with the digits of the last number; a finger sees none", () => {
    const fine = gridSizes(false);
    expect(leadFor(fine, 0)).toBe(fine.lead);
    expect(leadFor(fine, 999)).toBe(fine.lead);
    expect(leadFor(fine, 1000)).toBe(fine.lead + 8);
    expect(leadFor(fine, 100_000)).toBe(fine.lead + 24);
    const coarse = gridSizes(true);
    expect(leadFor(coarse, 100_000)).toBe(coarse.lead);
  });
});
