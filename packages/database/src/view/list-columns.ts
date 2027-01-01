import type { Field } from "../model.ts";

/** Space between the properties of a list row (px). */
const GAP = 16;
/** What the name of a row keeps for itself, however many properties there are (px). */
const TITLE = 220;

/** The width a property needs in a list (px): the same in every row, so that values stand under each other. */
export function propWidth(field: Field): number {
  switch (field.type) {
    case "checkbox":
      return Math.min(160, 32 + field.name.length * 7);
    case "number":
      // An amount brings its currency and its cents.
      return field.format === "currency"
        ? Math.min(224, 112 + field.name.length * 7)
        : Math.min(168, 56 + field.name.length * 6);
    case "select":
      return 112;
    case "date":
      return field.includeTime ? 176 : field.range ? 200 : 104;
    case "createdAt":
    case "updatedAt":
      return 176;
    case "rating":
      return 24 + (field.max ?? 5) * 15;
    case "person":
    case "createdBy":
    case "updatedBy":
      return 128;
    default:
      return 160;
  }
}

/**
 * The properties a list row of this width has room for, in the order of the view. The last ones go first: a value is
 * shown whole or not at all, and the row's page has the rest.
 *
 * @example
 * fittingProps([{ id: "s", name: "Status", type: "select", options: [] }], 200) // []
 */
export function fittingProps(fields: readonly Field[], width: number): readonly Field[] {
  let left = width - TITLE;
  const shown: Field[] = [];
  for (const f of fields) {
    left -= propWidth(f) + GAP;
    if (left < 0) break;
    shown.push(f);
  }
  return shown;
}
