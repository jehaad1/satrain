/** How long a word takes to be there (ms); the same as `satrain-ai-word` in the styles. */
const FADE_MS = 320;
/** Drawings, equations and code are made of pieces that must not be split. */
const WHOLE = "pre, svg, math, .katex, [data-math]";

interface Piece {
  readonly from: number;
  readonly to: number;
  readonly at: number;
}

/** What is known of a block that is being written: how much of it there was, and what came lately. */
export interface Arrivals {
  length: number;
  pieces: readonly Piece[];
}
export const noArrivals = (): Arrivals => ({ length: 0, pieces: [] });

/**
 * Let the words that have just come fade in. The block is drawn anew with each of them, so every piece that is still on
 * its way is wrapped again, as far along as it was.
 */
export function showArriving(root: HTMLElement, seen: Arrivals, now: number): void {
  const length = root.textContent?.length ?? 0;
  const pieces = seen.pieces.filter((p) => now - p.at < FADE_MS && p.to <= length);
  if (length > seen.length) pieces.push({ from: seen.length, to: length, at: now });
  seen.length = length;
  seen.pieces = pieces;
  const first = pieces[0]?.from;
  if (first === undefined) return;
  const doc = root.ownerDocument;
  const walk = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const texts: { readonly node: Text; readonly start: number }[] = [];
  let start = 0;
  for (let node = walk.nextNode(); node; node = walk.nextNode()) {
    const text = node as Text; // as-ok: only text nodes are shown
    if (start + text.length > first && !text.parentElement?.closest(WHOLE))
      texts.push({ node: text, start });
    start += text.length;
  }
  for (const { node, start: at } of texts) {
    // From the end, so that the places before a cut stay what they are.
    for (const p of [...pieces].reverse()) {
      const from = Math.max(0, p.from - at);
      const to = Math.min(node.length, p.to - at);
      if (from >= to) continue;
      const range = doc.createRange();
      range.setStart(node, from);
      range.setEnd(node, to);
      const word = doc.createElement("span");
      word.className = "satrain-ai-word";
      word.style.animationDelay = `${p.at - now}ms`;
      range.surroundContents(word);
    }
  }
}
