/**
 * Where item `i` of a list stands while the item at `from` is dragged to `gap` (0 = before the first): the others have
 * already made room, so letting go changes nothing on the screen.
 *
 * @example
 * [0, 1, 2, 3].map((i) => dragPlace(i, { from: 0, gap: 3 })) // [2, 0, 1, 3]
 */
export function dragPlace(
  i: number,
  drag: { readonly from: number; readonly gap: number } | null,
): number {
  if (!drag) return i;
  const to = drag.gap > drag.from ? drag.gap - 1 : drag.gap;
  if (i === drag.from) return to;
  if (i > drag.from && i <= to) return i - 1;
  if (i < drag.from && i >= to) return i + 1;
  return i;
}
