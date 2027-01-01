import { describe, expect, it } from "vitest";
import { computeFormulas } from "../src/formula/index.ts";
import {
  aggregate,
  evaluateQuery,
  type Field,
  type FilterGroup,
  type FilterOp,
  filterRows,
  foldText,
  groupRows,
  matchesFilter,
  operatorsFor,
  orderBetween,
  relativeWindow,
  sortRows,
  templateData,
} from "../src/index.ts";
import { groupText } from "../src/query.ts";
import { cellOf, dateText, isFormulaError, type ValueContext } from "../src/values.ts";
import { CTX, FIELDS, makeIds, NOW, rows, tasks } from "./fixtures.ts";

const data = rows([
  { name: "Café", n: 3, s: "a", m: ["x"], d: "2026-03-09", c: true },
  { name: "cafe latte", n: 10, s: "b", m: ["x", "y"], d: "2026-03-12" },
  { name: "كتاب", n: 7, s: "a", d: "2026-03-20T10:00:00Z", c: false },
  { name: "", s: "b", m: [] },
  { name: "Zed", n: -2 },
]);
const fmap = new Map(FIELDS.map((f) => [f.id, f]));
const and = (...items: FilterGroup["items"][number][]): FilterGroup => ({
  kind: "group",
  mode: "and",
  items,
});
const ids = (rs: readonly { id: string }[]): string[] => rs.map((r) => r.id);

describe("EC-DBX-01 · filters per field type", () => {
  it("text contains is case/diacritics-insensitive", () => {
    const f = and({ kind: "condition", field: "name", op: "contains", value: "CAFE" });
    expect(ids(filterRows(data, FIELDS, { filter: f }, CTX))).toEqual(["r1", "r2"]);
  });
  it("Arabic letter forms fold in search", () => {
    expect(ids(filterRows(data, FIELDS, { search: "كتاب" }, CTX))).toEqual(["r3"]);
    expect(ids(filterRows(data, FIELDS, { search: "ZED" }, CTX))).toEqual(["r5"]);
  });
  it("numbers compare numerically and empties never match gt/lt", () => {
    const gt = and({ kind: "condition", field: "n", op: "gt", value: 2 });
    expect(ids(filterRows(data, FIELDS, { filter: gt }, CTX))).toEqual(["r1", "r2", "r3"]);
    const lt = and({ kind: "condition", field: "n", op: "lt", value: 5 });
    expect(ids(filterRows(data, FIELDS, { filter: lt }, CTX))).toEqual(["r1", "r5"]);
  });
  it("select / multiSelect set operators", () => {
    expect(
      ids(
        filterRows(
          data,
          FIELDS,
          { filter: and({ kind: "condition", field: "s", op: "is", value: "a" }) },
          CTX,
        ),
      ),
    ).toEqual(["r1", "r3"]);
    expect(
      ids(
        filterRows(
          data,
          FIELDS,
          { filter: and({ kind: "condition", field: "m", op: "hasAll", value: ["x", "y"] }) },
          CTX,
        ),
      ),
    ).toEqual(["r2"]);
    expect(
      ids(
        filterRows(
          data,
          FIELDS,
          { filter: and({ kind: "condition", field: "m", op: "hasNone", value: ["x"] }) },
          CTX,
        ),
      ),
    ).toEqual(["r3", "r4", "r5"]);
  });
  it("checkbox, empty and nested OR groups", () => {
    expect(
      ids(
        filterRows(
          data,
          FIELDS,
          { filter: and({ kind: "condition", field: "c", op: "checked" }) },
          CTX,
        ),
      ),
    ).toEqual(["r1"]);
    expect(
      ids(
        filterRows(
          data,
          FIELDS,
          { filter: and({ kind: "condition", field: "n", op: "isEmpty" }) },
          CTX,
        ),
      ),
    ).toEqual(["r4"]);
    const either = and({
      kind: "group",
      mode: "or",
      items: [
        { kind: "condition", field: "name", op: "is", value: "zed" },
        { kind: "condition", field: "s", op: "is", value: "b" },
      ],
    });
    expect(ids(filterRows(data, FIELDS, { filter: either }, CTX))).toEqual(["r2", "r4", "r5"]);
  });
  it("a condition without a value yet filters nothing (a freshly added filter row)", () => {
    for (const value of ["", undefined, null, []]) {
      const f = and({ kind: "condition", field: "name", op: "contains", value });
      expect(filterRows(data, FIELDS, { filter: f }, CTX)).toHaveLength(data.length);
    }
    const zero = and({ kind: "condition", field: "n", op: "eq", value: 0 });
    expect(filterRows(data, FIELDS, { filter: zero }, CTX)).toHaveLength(0); // 0 is a real value
  });
  it("a condition on a removed field is ignored, not 'match nothing'", () => {
    const f = and({ kind: "condition", field: "gone", op: "is", value: "q" });
    expect(data.every((r) => matchesFilter(r, f, fmap, CTX))).toBe(true);
  });
  it("operators are offered per type", () => {
    expect(operatorsFor(FIELDS[1] as (typeof FIELDS)[number])).toContain("gte");
    expect(operatorsFor(FIELDS[5] as (typeof FIELDS)[number])).toEqual(["checked", "unchecked"]);
  });
});

describe("EC-DBX-02 · date filters (relative, ranges, date-only vs time)", () => {
  it("is / before / after use calendar days", () => {
    expect(
      ids(
        filterRows(
          data,
          FIELDS,
          { filter: and({ kind: "condition", field: "d", op: "is", value: "2026-03-20" }) },
          CTX,
        ),
      ),
    ).toEqual(["r3"]);
    expect(
      ids(
        filterRows(
          data,
          FIELDS,
          { filter: and({ kind: "condition", field: "d", op: "before", value: "2026-03-10" }) },
          CTX,
        ),
      ),
    ).toEqual(["r1"]);
    expect(
      ids(
        filterRows(
          data,
          FIELDS,
          { filter: and({ kind: "condition", field: "d", op: "after", value: "2026-03-10" }) },
          CTX,
        ),
      ),
    ).toEqual(["r2", "r3"]);
  });
  it("within is relative to the injected now", () => {
    const next7 = and({
      kind: "condition",
      field: "d",
      op: "within",
      value: { dir: "next", n: 7, unit: "day" },
    });
    expect(ids(filterRows(data, FIELDS, { filter: next7 }, CTX))).toEqual(["r2"]);
    const past2 = and({
      kind: "condition",
      field: "d",
      op: "within",
      value: { dir: "past", n: 2, unit: "day" },
    });
    expect(ids(filterRows(data, FIELDS, { filter: past2 }, CTX))).toEqual(["r1"]);
    expect(relativeWindow({ dir: "past", n: 1, unit: "month" }, NOW)[0]).toBe(
      Date.parse("2026-02-10T00:00:00Z"),
    );
  });
  it("a range overlaps the window", () => {
    const f = [...FIELDS];
    const span = rows([{ d: { start: "2026-03-01", end: "2026-03-15" } }]);
    const next = and({
      kind: "condition",
      field: "d",
      op: "within",
      value: { dir: "next", n: 1, unit: "day" },
    });
    expect(filterRows(span, f, { filter: next }, CTX)).toHaveLength(1);
  });
});

describe("EC-DBX-03 · sorting and grouping", () => {
  it("empties sort last in both directions; text is numeric-aware", () => {
    expect(ids(sortRows(data, FIELDS, [{ field: "n", dir: "asc" }], CTX))).toEqual([
      "r5",
      "r1",
      "r3",
      "r2",
      "r4",
    ]);
    expect(ids(sortRows(data, FIELDS, [{ field: "n", dir: "desc" }], CTX))).toEqual([
      "r2",
      "r3",
      "r1",
      "r5",
      "r4",
    ]);
    const named = rows([{ name: "item 10" }, { name: "item 2" }, { name: "Item 1" }]);
    expect(ids(sortRows(named, FIELDS, [{ field: "name", dir: "asc" }], CTX))).toEqual([
      "r3",
      "r2",
      "r1",
    ]);
  });
  it("the sort is stable: ties keep manual order", () => {
    expect(ids(sortRows(data, FIELDS, [{ field: "s", dir: "asc" }], CTX))).toEqual([
      "r1",
      "r3",
      "r2",
      "r4",
      "r5",
    ]);
  });
  it("select groups list every option in option order, multiSelect duplicates, empty group last and only when used", () => {
    const g = groupRows(data, FIELDS, { field: "s" }, CTX);
    expect(g.map((x) => [x.key, ids(x.rows)])).toEqual([
      ["a", ["r1", "r3"]],
      ["b", ["r2", "r4"]],
      [null, ["r5"]],
    ]);
    const multi = groupRows(data, FIELDS, { field: "m" }, CTX);
    expect(multi.map((x) => [x.key, ids(x.rows)])).toEqual([
      ["x", ["r1", "r2"]],
      ["y", ["r2"]],
      [null, ["r3", "r4", "r5"]],
    ]);
    expect(
      groupRows(data, FIELDS, { field: "s", hideEmpty: true, order: ["b"] }, CTX).map((x) => x.key),
    ).toEqual(["b", "a", null]);
  });
  it("evaluateQuery pages with a cursor and reports totals and groups", () => {
    const first = evaluateQuery(
      data,
      FIELDS,
      { limit: 2, sort: [{ field: "n", dir: "asc" }], group: { field: "s" } },
      CTX,
    );
    expect(first.totalCount).toBe(5);
    expect(first.rows).toHaveLength(2);
    expect(first.groups?.map((g) => g.count)).toEqual([2, 2, 1]);
    const second = evaluateQuery(
      data,
      FIELDS,
      { limit: 2, cursor: first.nextCursor as string, group: { field: "s" } },
      CTX,
    );
    expect(second.rows).toHaveLength(2);
    const last = evaluateQuery(data, FIELDS, { limit: 2, cursor: "4" }, CTX);
    expect(last.nextCursor).toBeNull();
  });
});

describe("EC-DBX-04 · ASCII fast path of foldText equals the full fold", () => {
  it("every printable ASCII pair agrees with core fold", async () => {
    const { fold } = await import("@satrain/core");
    const all = Array.from({ length: 128 }, (_, i) => String.fromCharCode(i)).join("");
    const full = fold(all, {
      caseSensitive: false,
      ignoreDiacritics: true,
      arabicFolding: "standard",
      locale: "en",
    }).norm;
    expect(foldText(all, "en")).toBe(full);
  });
});

describe("EC-DBX-04 · aggregates and order keys", () => {
  const f = (id: string): (typeof FIELDS)[number] =>
    FIELDS.find((x) => x.id === id) as (typeof FIELDS)[number];
  it("numeric summaries ignore empties; empty input is null, never NaN", () => {
    expect(aggregate("sum", f("n"), data, CTX)).toBe(18);
    expect(aggregate("avg", f("n"), data, CTX)).toBe(4.5);
    expect(aggregate("median", f("n"), data, CTX)).toBe(5);
    expect(aggregate("min", f("n"), data, CTX)).toBe(-2);
    expect(aggregate("max", f("n"), [], CTX)).toBeNull();
    expect(aggregate("percentFilled", f("n"), [], CTX)).toBeNull();
  });
  it("counts, percents and dates", () => {
    expect(aggregate("countEmpty", f("n"), data, CTX)).toBe(1);
    expect(aggregate("percentFilled", f("n"), data, CTX)).toBe(0.8);
    expect(aggregate("percentChecked", f("c"), data, CTX)).toBe(0.2);
    expect(aggregate("earliest", f("d"), data, CTX)).toBe("2026-03-09");
    expect(aggregate("latest", f("d"), data, CTX)).toBe("2026-03-20");
  });
  it("orderBetween is strictly between neighbors", () => {
    expect(orderBetween(undefined, undefined)).toBe(1024);
    expect(orderBetween(1, 2)).toBe(1.5);
    expect(orderBetween(undefined, 10)).toBeLessThan(10);
    expect(orderBetween(10, undefined)).toBeGreaterThan(10);
  });
});

describe("EC-DBX-05 · templates are self-consistent", () => {
  it("tasks template: every view only references existing fields; formula computes", () => {
    const { schema, rows: rs } = tasks();
    const ids = new Set(schema.fields.map((f) => f.id));
    for (const v of schema.views) {
      for (const id of v.visibleFields) expect(ids.has(id)).toBe(true);
      if (v.group) expect(ids.has(v.group.field)).toBe(true);
    }
    expect(rs.length).toBeGreaterThan(3);
  });
  it.each(["en", "ar"])(
    "the sample's formula never fails, also for a task without a date (%s)",
    (locale) => {
      const { schema, rows: rs } = templateData("tasks", { now: NOW, ids: makeIds(), locale });
      const formulas = schema.fields.filter((f) => f.type === "formula");
      expect(formulas.length).toBeGreaterThan(0);
      const ctx = { ...CTX, computed: computeFormulas(rs, schema.fields, CTX) };
      for (const f of formulas)
        for (const r of rs) expect(isFormulaError(cellOf(r, f, ctx))).toBe(false);
    },
  );
});

describe("dates in Arabic name the month, with Western digits", () => {
  it("dateText", () => {
    expect(dateText("2026-03-06", "ar", false)).toBe("6 مارس 2026");
    expect(dateText({ start: "2026-03-06", end: "2026-03-09" }, "ar", false)).toBe("6–9 مارس 2026");
  });
});

describe("EC-DBX-92 groups, sorts and filters by what a value means", () => {
  const fields: readonly Field[] = [
    { id: "price", name: "Price", type: "number", format: "currency", currency: "USD" },
    { id: "part", name: "Part", type: "number", format: "percent" },
    { id: "at", name: "At", type: "date", includeTime: true },
    { id: "ok", name: "Done", type: "checkbox" },
    { id: "who", name: "Who", type: "person" },
    {
      id: "s",
      name: "Status",
      type: "select",
      options: [
        { id: "z", label: "To do", color: "gray" },
        { id: "y", label: "Doing", color: "blue" },
        { id: "x", label: "Done", color: "green" },
      ],
    },
  ];
  const at = (h: number, m: number): string => new Date(2026, 2, 4, h, m).toISOString(); // on the viewer's clock
  const list = rows([
    { price: 89.5, part: 0.1, at: at(23, 50), ok: true, who: ["u2", "u1"], s: "x" },
    { price: 15000, part: 0.55, at: at(0, 10), who: "u1", s: "z" },
    { price: -45.25, part: 1, at: "2026-03-03", who: ["u3"], s: "y" },
    { price: 0 },
  ]);
  const names: Record<string, string> = { u1: "Zain", u2: "Amal", u3: "Lina" };
  const ctx: ValueContext = { ...CTX, nameOf: (id) => names[id] };
  const keys = (field: string, dir?: "asc" | "desc"): readonly (string | null)[] =>
    groupRows(list, fields, { field }, ctx, dir ? [{ field, dir }] : []).map((g) => g.key);
  const kept = (field: string, op: FilterOp, value?: unknown): readonly string[] =>
    ids(
      filterRows(
        list,
        fields,
        {
          filter: { kind: "group", mode: "and", items: [{ kind: "condition", field, op, value }] },
        },
        ctx,
      ),
    );

  it("groups stand in the order of their values, backwards when the view is sorted so", () => {
    expect(keys("price")).toEqual(["-45.25", "0", "89.5", "15000"]);
    expect(keys("price", "desc")).toEqual(["15000", "89.5", "0", "-45.25"]);
    expect(keys("at")).toEqual(["2026-03-03", "2026-03-04", null]);
    expect(keys("who"), "by name, each person once").toEqual(["u2", "u3", "u1", null]);
    expect(keys("s")).toEqual(["z", "y", "x", null]);
    expect(keys("s", "desc")).toEqual(["z", "y", "x", null]);
    expect(keys("ok"), "both sides, also with nothing in one").toEqual(["false", "true"]);
    expect(groupRows([], fields, { field: "ok" }, ctx).map((g) => g.key)).toEqual([
      "false",
      "true",
    ]);
  });
  it("a group is named as its field shows the value", () => {
    const text = (id: string, key: string): string | null => {
      const field = fields.find((f) => f.id === id);
      return field ? groupText(field, key, ctx) : null;
    };
    expect(text("price", "-45.25")).toBe("-$45.25");
    expect(text("part", "0.55")).toBe("55%");
    expect(text("at", "2026-03-04")).toBe("Mar 4, 2026");
    expect(text("who", "u1")).toBe("Zain");
    expect(text("s", "x")).toBe("Done");
  });
  it("choices sort by their list, people by their names", () => {
    const by = (field: string): readonly string[] =>
      ids(sortRows(list, fields, [{ field, dir: "asc" }], ctx));
    expect(by("s")).toEqual(["r2", "r3", "r1", "r4"]);
    expect(by("who")).toEqual(["r1", "r3", "r2", "r4"]);
  });
  it("people are filtered by who they are, and an older filter by a part of the name still works", () => {
    expect(kept("who", "hasAny", ["u1"])).toEqual(["r1", "r2"]);
    expect(kept("who", "hasAll", ["u1", "u2"])).toEqual(["r1"]);
    expect(kept("who", "hasNone", ["u1"])).toEqual(["r3", "r4"]);
    expect(kept("who", "contains", "lin")).toEqual(["r3"]);
  });
  it("a day is the day the cell names, whatever the zone", () => {
    expect(kept("at", "is", "2026-03-04")).toEqual(["r1", "r2"]);
    expect(kept("at", "before", "2026-03-04")).toEqual(["r3"]);
  });
});

describe("EC-DBX-107 · what looks empty is sorted, filtered and counted as empty", () => {
  const fields: readonly Field[] = [
    { id: "ok", name: "Approved", type: "checkbox" },
    { id: "stars", name: "Stars", type: "rating", max: 5 },
    { id: "sum", name: "Sum", type: "formula", expression: "1", resultType: "number" },
  ];
  const list = rows([
    {},
    { ok: false, stars: 0 },
    { ok: true, stars: 3 },
    { ok: true, stars: 1 },
    { ok: null, stars: null },
  ]);
  const [a, b, c, d, e] = list.map((r) => r.id);
  const order = (field: string, dir: "asc" | "desc", ctx: ValueContext = CTX) =>
    sortRows(list, fields, [{ field, dir }], ctx).map((r) => r.id);

  it("a box nobody touched stands with the unchecked ones", () => {
    expect(order("ok", "asc")).toEqual([a, b, e, c, d]);
    expect(order("ok", "desc")).toEqual([c, d, a, b, e]);
  });
  it("no stars is no rating, stored as a zero or not at all", () => {
    expect(order("stars", "asc")).toEqual([d, c, a, b, e]);
    expect(order("stars", "desc")).toEqual([c, d, a, b, e]);
    const [, stars] = fields;
    if (!stars) throw new Error("no field");
    expect(aggregate("avg", stars, list, CTX)).toBe(2);
    expect(aggregate("countEmpty", stars, list, CTX)).toBe(3);
    const empty: FilterGroup = {
      kind: "group",
      mode: "and",
      items: [{ kind: "condition", field: "stars", op: "isEmpty" }],
    };
    expect(filterRows(list, fields, { filter: empty }, CTX)).toHaveLength(3);
  });
  it("an error comes after the values and before nothing, in both directions", () => {
    const error = { error: "ref", message: "Missing field" } as const;
    const values = [null, error, 2, 5, null];
    const computed = new Map(list.map((r, i) => [r.id, { sum: values[i] ?? null }]));
    const ctx = { ...CTX, computed } as ValueContext; // as-ok: a short error value for the test
    expect(order("sum", "asc", ctx)).toEqual([c, d, b, a, e]);
    expect(order("sum", "desc", ctx)).toEqual([d, c, b, a, e]);
  });
});
