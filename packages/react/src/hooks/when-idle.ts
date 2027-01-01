/** Run `task` when the browser has nothing better to do (at the latest after two seconds). Returns how to cancel it. */
export function whenIdle(win: Window, task: () => void): () => void {
  if (typeof win.requestIdleCallback === "function") {
    const id = win.requestIdleCallback(task, { timeout: 2000 });
    return () => win.cancelIdleCallback(id);
  }
  const id = win.setTimeout(task, 300); // Safari
  return () => win.clearTimeout(id);
}
