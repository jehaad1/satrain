import { expect, test } from "vitest";
import type { Field, View } from "../src/model.ts";
import { columnsOf } from "../src/ui/table/layout.ts";

const fields: readonly Field[] = [
  { id: "name", name: "Name", type: "text" },
  { id: "due", name: "Due", type: "date" },
];
const view = { id: "v", name: "All", type: "table", order: 0 } as unknown as View; // as-ok: a view with nothing set
const due = (locale: string): number => columnsOf(view, fields, {}, 46, 900, locale)[1]?.width ?? 0;

test("EC-DBX-132 a column of days is as wide as its language writes one, and no wider where it is short", () => {
  expect(due("en")).toBe(132);
  expect(due("de")).toBe(132);
  expect(due("pt-BR")).toBeGreaterThanOrEqual(150); // 28 de dez. de 2026
  expect(due("pt-BR")).toBeLessThanOrEqual(180);
});
