import type { OverlayProps } from "@satrain/react";

/** What the agent's panel needs below the editor to stand there. */
const PANEL_ROOM = 320;

/**
 * Where the agent's panel hangs: under a small editor, and at the top of one that fills the window (below its toolbar),
 * where there is no room beside it.
 */
export function besidePage(root: HTMLElement): NonNullable<OverlayProps["anchor"]> {
  return {
    contextElement: root,
    getBoundingClientRect: () => {
      const page = root.getBoundingClientRect();
      const win = root.ownerDocument.defaultView;
      if (!win || win.innerHeight - page.bottom >= PANEL_ROOM) return page;
      const bar = root.querySelector(":scope > .satrain-editor > .satrain-toolbar");
      const end = bar?.getBoundingClientRect().bottom ?? page.top;
      return new DOMRect(page.left, Math.max(0, end), page.width, 0);
    },
  };
}
