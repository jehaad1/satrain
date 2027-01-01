import { describe, expect, it } from "vitest";
import type { Field, Row, View } from "../src/model.ts";
import { chartColors } from "../src/ui/chart/colors.ts";
import { readClock, readDay } from "../src/view/read-date.ts";
import { colorFieldOf, tintOf } from "../src/view/tint.ts";

const now = Date.UTC(2026, 2, 10, 12);
const en = { locale: "en-US", now };

describe("EC-DBX-61 a date is read the way people type it", () => {
  it("numbers in the order of the locale, with or without a year", () => {
    expect(readDay("2026-03-11", en)).toBe("2026-03-11");
    expect(readDay("3/11/2026", en)).toBe("2026-03-11");
    expect(readDay("3/11", en)).toBe("2026-03-11");
    expect(readDay("11/3/26", { locale: "en-GB", now })).toBe("2026-03-11");
    expect(readDay("11.3.", { locale: "de", now })).toBe("2026-03-11");
  });
  it("month names of the locale and English ones, in either order", () => {
    expect(readDay("mar 11", en)).toBe("2026-03-11");
    expect(readDay("11 March 2027", en)).toBe("2027-03-11");
    expect(readDay("Mar 11, 2026", en)).toBe("2026-03-11");
    expect(readDay("١١ مارس", { locale: "ar", now })).toBe("2026-03-11");
  });
  it("days near today, in English and Arabic", () => {
    expect(readDay("Tomorrow", en)).toBe("2026-03-11");
    expect(readDay("yesterday", en)).toBe("2026-03-09");
    expect(readDay("غدا", { locale: "ar", now })).toBe("2026-03-11");
  });
  it("what is no date is not made into one", () => {
    for (const s of ["", "2/31/2026", "13/45", "soon", "mar", "11 mar apr", "1 2 3 mar"])
      expect(readDay(s, en), s).toBeNull();
  });
  it("times on both clocks, with Arabic digits and halves of the day", () => {
    expect(
      ["17:30", "5pm", "5:30 PM", "9", "12 am", "12pm", "٥:٣٠ م", "٩ ص"].map(readClock),
    ).toEqual(["17:30", "17:00", "17:30", "09:00", "00:00", "12:00", "17:30", "09:00"]);
    expect(["25", "13pm", "5:75", "noon", ""].map(readClock)).toEqual([
      null,
      null,
      null,
      null,
      null,
    ]);
  });
});

describe("EC-DBX-62 colors of events, bars and charts", () => {
  const status: Field = {
    id: "s",
    name: "Status",
    type: "select",
    options: [
      { id: "a", label: "A", color: "green" },
      { id: "b", label: "B", color: "blue" },
      { id: "c", label: "C", color: "blue" },
    ],
  };
  const tags: Field = { ...status, id: "t", name: "Tags", type: "multiSelect" };
  const fields = [{ id: "n", name: "Name", type: "text" } as const, tags, status];
  const view = (config?: Record<string, unknown>): View =>
    ({ id: "v", name: "V", type: "calendar", ...(config ? { config } : {}) }) as View; // as-ok: test view
  const row = (values: Row["values"]): Row => ({ id: "r", values }) as Row; // as-ok: test row
  it("the first select field colors a view until it names another one, or none", () => {
    expect(colorFieldOf(view(), fields)?.id).toBe("s");
    expect(colorFieldOf(view({ colorField: "t" }), fields)?.id).toBe("t");
    expect(colorFieldOf(view({ colorField: "" }), fields)).toBeUndefined();
    expect(colorFieldOf(view({ colorField: "gone" }), fields)?.id).toBe("s");
  });
  it("a row has the color of its option; none, a removed one and no field have none", () => {
    expect(tintOf(row({ s: "a" }), status)).toBe("green");
    expect(tintOf(row({ t: ["b", "a"] }), tags)).toBe("blue");
    expect(tintOf(row({ s: "x" }), status)).toBeUndefined();
    expect(tintOf(row({}), status)).toBeUndefined();
    expect(tintOf(row({ s: "a" }), undefined)).toBeUndefined();
  });
  it("a chart takes the options' colors only while they tell its parts apart", () => {
    const parts = (...keys: string[]) => ({
      categories: keys.map((key) => ({ key, label: key })),
      series: [],
    });
    const bar = { kind: "bar", x: "s" } as const;
    expect([0, 1].map(chartColors(bar, fields, parts("a", "b")).category)).toEqual([
      "green",
      "blue",
    ]);
    expect([0, 1].map(chartColors(bar, fields, parts("b", "c")).category)).toEqual([
      "blue",
      "blue",
    ]);
    const pie = chartColors({ ...bar, kind: "pie" }, fields, parts("b", "c"));
    expect([0, 1].map(pie.category)).toEqual(["blue", "green"]);
  });
});
