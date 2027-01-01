/**
 * Fetch something once the browser has nothing else to do (Safari has no idle callback: after a moment). Returns how to
 * call it off.
 */
export function whenIdle(win: Window | null | undefined, task: () => void): () => void {
  if (!win) return () => undefined;
  if (typeof win.requestIdleCallback === "function") {
    const id = win.requestIdleCallback(task, { timeout: 4000 });
    return () => win.cancelIdleCallback(id);
  }
  const id = win.setTimeout(task, 1500);
  return () => win.clearTimeout(id);
}
