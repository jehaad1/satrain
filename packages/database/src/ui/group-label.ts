import type { Field } from "../model.ts";
import { GROUP_ERROR, groupText } from "../query.ts";
import { computedType } from "../values.ts";
import type { DatabaseUI } from "./context.tsx";

/** Display text of a group key: an option, a name, a day or a number as its field shows it, and words for the rest. */
export function groupLabel(
  field: Field | undefined,
  key: string | null,
  t: DatabaseUI["t"],
  ctx: DatabaseUI["ctx"],
): string {
  if (!field) return key ?? t("database.group.empty");
  if (key === null) return t("database.board.noValue", { field: field.name });
  if (key === GROUP_ERROR) return t("database.group.error", { field: field.name });
  if (field.type === "checkbox" || computedType(field) === "boolean")
    return key === "true" ? field.name : t("database.group.not", { field: field.name });
  return groupText(field, key, ctx) ?? t("database.cell.linkedRow");
}
