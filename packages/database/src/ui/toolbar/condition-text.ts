import type { SatrainEditor } from "@satrain/core";
import type { CellValue, Field, FilterCondition, RelativeRange } from "../../model.ts";
import { inlineText, isEmpty, type ValueContext } from "../../values.ts";
import { valueKind } from "../../view/filter-ui.ts";

/** One condition in words: "Status is Done", "Due is within next 7 days"; only the field while nothing is chosen yet. */
export function conditionText(
  condition: FilterCondition,
  field: Field | undefined,
  t: SatrainEditor["t"]["t"],
  ctx: ValueContext,
): string {
  if (!field) return t("database.filter.unknown");
  const op = t(`database.op.${condition.op}` as "database.op.is");
  const kind = valueKind(field, condition.op);
  if (kind === "none") return `${field.name} ${op}`;
  if (kind === "relative") {
    const r = condition.value as RelativeRange | undefined; // as-ok: written by the relative editor
    if (!r) return field.name;
    const unit = t(`database.unit.${r.unit}` as "database.unit.day", { count: r.n });
    return `${field.name} ${op} ${t(`database.within.${r.dir}` as "database.within.next")} ${r.n} ${unit}`;
  }
  const value = condition.value as CellValue; // as-ok: written by the value editor of this field
  if (isEmpty(value)) return field.name;
  return `${field.name} ${op} ${inlineText(field, value, ctx)}`;
}
