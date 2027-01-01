import type { ColorToken, Field, Row, View } from "../model.ts";
import { configString } from "./model.ts";

/** A field whose options have colors. */
export type ColorField = Extract<Field, { type: "select" | "multiSelect" }>;
const hasColors = (f: Field): f is ColorField => f.type === "select" || f.type === "multiSelect";

/** The fields that can color what a view draws. */
export const colorFieldsOf = (fields: readonly Field[]): readonly ColorField[] =>
  fields.filter(hasColors);

/**
 * The field that colors events and bars: the one the view names (`config.colorField`, `""` for none), else the first
 * select field, so that a calendar has its colors without anybody asking for them.
 */
export function colorFieldOf(view: View, fields: readonly Field[]): ColorField | undefined {
  const named = configString(view, "colorField");
  const all = colorFieldsOf(fields);
  if (view.config?.["colorField"] === "") return undefined;
  return all.find((f) => f.id === named) ?? all.find((f) => f.type === "select");
}

/** The color of a row: that of its (first) option. */
export function tintOf(row: Row, field: ColorField | undefined): ColorToken | undefined {
  if (!field) return undefined;
  const value = row.values[field.id];
  const id = Array.isArray(value) ? value[0] : value;
  return field.options.find((o) => o.id === id)?.color;
}
