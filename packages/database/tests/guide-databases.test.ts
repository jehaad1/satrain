import { databaseTools } from "@satrain/ai";
import { describe, expect, it } from "vitest";
import {
  type CellValue,
  CSV_LIMITS,
  computeFormulas,
  type DatabaseSchema,
  databaseAiSource,
  isFormulaError,
  memoryDatabaseAdapter,
  parseCsv,
  type Row,
  renameFieldRef,
} from "../src/index.ts";

const row: Row = { id: "r1", order: 1024, values: {}, createdAt: 1, updatedAt: 1 };
const data = {
  schema: {
    name: "Orders",
    fields: [{ id: "name", name: "Name", type: "text" as const }],
    views: [{ id: "v", name: "All", type: "table" as const, visibleFields: ["name"] }],
  },
  rows: [row],
};

describe("docs/guide/databases.md · questions, formulas, limits", () => {
  it("the assistant reads only the databases that are named, and cannot change them", async () => {
    const adapter = memoryDatabaseAdapter({ databases: { tasks: data, secret: data } });
    const source = databaseAiSource(adapter, { databases: ["tasks"] });
    expect((await source.list()).map((d) => d.id)).toEqual(["tasks"]);
    expect(await source.schema("secret")).toBeNull();
    const tools = databaseTools(source);
    expect(tools.length).toBeGreaterThan(0);
    expect(tools.every((t) => !/create|update|delete|insert/i.test(t.name))).toBe(true);
  });

  it("the two formulas of the page work, follow a rename, and a mistake shows as #REF", () => {
    const run = (expression: string, values: Readonly<Record<string, CellValue>>): unknown => {
      const fields: DatabaseSchema["fields"] = [
        { id: "p", name: "Price", type: "number" },
        { id: "q", name: "Quantity", type: "number" },
        { id: "d", name: "Done", type: "checkbox" },
        { id: "u", name: "Due", type: "date" },
        { id: "f", name: "F", type: "formula", expression },
      ];
      const out = computeFormulas([{ ...row, values }], fields, {
        locale: "en",
        now: Date.parse("2026-12-28T00:00:00Z"),
      });
      const cell = out.get("r1")?.["f"];
      return isFormulaError(cell) ? cell.error : cell;
    };
    const late =
      'if(prop("Done"), "Done", dateBetween(prop("Due"), today(), "days") < 0 ? "Late" : "")';
    expect(run('prop("Price") * prop("Quantity")', { p: 3, q: 4 })).toBe("12");
    expect(run(late, { d: true })).toBe("Done");
    expect(run(late, { d: false, u: "2026-12-01" })).toBe("Late");
    expect(run(late, { d: false, u: "2027-01-05" })).toBe("");
    expect(run('prop("Gone") + 1', {})).toBe("#REF");
    expect(renameFieldRef('prop("Price") * 2', "Price", "Cost")).toBe('prop("Cost") * 2');
  });

  it("CSV reads up to 100,000 rows and 200 columns", () => {
    expect(CSV_LIMITS).toMatchObject({ rows: 100_000, columns: 200 });
    const wide = parseCsv(Array.from({ length: 201 }, (_, i) => `c${i}`).join(","));
    expect(wide.rows[0]).toHaveLength(200);
    expect(wide.truncated).toBe(true);
  });
});
