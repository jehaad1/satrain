/**
 * Take away the empty room some browsers leave after a root: Blink adds the font's own lead (0.4 em with STIX Two) to the
 * end of `msqrt`, WebKit none, so it is measured and not guessed. Before the first paint of the formula, once.
 */
export function closeRoots(math: Element): void {
  const roots = [...math.querySelectorAll<HTMLElement>("msqrt")];
  const view = math.ownerDocument.defaultView;
  if (roots.length === 0 || !view?.requestAnimationFrame) return;
  view.requestAnimationFrame(() => {
    const room = roots.map((root) => {
      const inside = root.lastElementChild?.getBoundingClientRect(); // geometry-ok: once per formula, all reads first
      if (!inside?.width) return 0;
      const size = Number.parseFloat(view.getComputedStyle(root).fontSize) || 16;
      return (root.getBoundingClientRect().right - inside.right) / size; // geometry-ok: as above
    });
    for (const [i, root] of roots.entries()) {
      const over = room[i] ?? 0;
      if (over > 0.05) root.style.marginInlineEnd = `${-over.toFixed(3)}em`;
    }
  });
}
