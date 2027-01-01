/** Lines of cards: each as tall as its tallest card. */
export interface Lines {
  /** Where each line starts (px from the top). */
  readonly tops: readonly number[];
  readonly heights: readonly number[];
  /** Height of all lines, with a gap around each. */
  readonly total: number;
}

/**
 * Lay cards of known heights out in lines of `cols`, without measuring anything.
 *
 * @example
 * layLines([10, 20, 30], 2, 4) // { tops: [4, 28], heights: [20, 30], total: 62 }
 */
export function layLines(heights: readonly number[], cols: number, gap: number): Lines {
  const tops: number[] = [];
  const tall: number[] = [];
  let y = gap;
  for (let i = 0; i < heights.length; i += cols) {
    const h = Math.max(0, ...heights.slice(i, i + cols));
    tops.push(y);
    tall.push(h);
    y += h + gap;
  }
  return { tops, heights: tall, total: y };
}

/** The line at a height (the last one that starts above it), at least 0. */
export function lineAt(lines: Lines, y: number): number {
  let low = 0;
  let high = lines.tops.length - 1;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if ((lines.tops[mid] ?? 0) <= y) low = mid;
    else high = mid - 1;
  }
  return Math.max(0, low);
}
