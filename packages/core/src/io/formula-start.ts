/** The first signs a spreadsheet runs a cell for, also in full width, and the tab and the line break it looks behind. */
const FORMULA_START = /^[=+\-@＝＋－＠\t\r]/;

/**
 * Would a spreadsheet run this text as a formula? Every CSV writer puts a `'` in front of such a cell.
 * @example
 * ```tsx
 * import { startsFormula } from "@satrain/core";
 *
 * startsFormula("=1+1"); // true
 * startsFormula("1+1"); // false
 * ```
 * @since 0.1.0
 */
export const startsFormula = (text: string): boolean => FORMULA_START.test(text);
