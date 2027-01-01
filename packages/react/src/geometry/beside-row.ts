import type { VirtualElement } from "@floating-ui/dom";
import { rectOf } from "./rect.ts";

/**
 * The place of a list beside `row`: next to the whole list the row is in, its first row level with it. It goes the way
 * the text runs, and on the way the lists before it had to turn at the edge of the window (EC-OVL-33).
 */
export function besideRow(
  from: HTMLElement,
  row: Element,
): VirtualElement & { readonly side: string } {
  const box = from.closest("[data-placement]") ?? from;
  const style = getComputedStyle(box);
  const rtl = style.direction === "rtl";
  const turned = /^(left|right)/.exec(box.getAttribute("data-placement") ?? "")?.[0];
  const inset =
    Number.parseFloat(style.paddingBlockStart) + Number.parseFloat(style.borderTopWidth);
  return {
    contextElement: row,
    side: turned ?? (rtl ? "left" : "right"),
    getBoundingClientRect: () => {
      const [across, at] = [rectOf(box), rectOf(row)];
      const top = at.top - (Number.isFinite(inset) ? inset : 0);
      return new DOMRect(across.left, top, across.width, at.height);
    },
  };
}
