import { afterEach, describe, expect, it, vi } from "vitest";
import { clearAbove } from "../src/geometry/clear-above.ts";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const VISIBLE = 384;
const AIR = 8;

/**
 * A page as Safari on an iPhone tells of it: boxes that are fixed follow a scroll until its visible part has moved too
 * (`settle`), and the docked list stands too high until it has the new inset (`render`).
 */
function phone(line: number, list: number) {
  let scrollY = 154;
  const start = scrollY;
  const eye = { pageTop: scrollY, height: VISIBLE, offsetTop: 0, scale: 1 };
  let rendered = scrollY;
  vi.stubGlobal("visualViewport", eye);
  vi.spyOn(window, "scrollY", "get").mockImplementation(() => scrollY);
  const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(((to: ScrollToOptions) => {
    scrollY += to.top ?? 0;
  }) as typeof window.scrollBy); // as-ok: only the options form is called
  const text = document.createElement("p");
  const el = document.createElement("div");
  document.body.append(text, el);
  text.getBoundingClientRect = () => new DOMRect(0, line - 28 - (scrollY - start), 300, 28);
  el.getBoundingClientRect = () =>
    new DOMRect(0, list - (scrollY - rendered), 300, VISIBLE - AIR - list);
  Object.defineProperty(el, "offsetHeight", { value: VISIBLE - AIR - list });
  el.style.setProperty("--satrain-keyboard-inset", "330px");
  el.style.bottom = `${330 + AIR}px`;
  return {
    text,
    el,
    scrollBy,
    settle: () => (eye.pageTop = scrollY),
    render: () => (rendered = scrollY),
    at: () => scrollY - start,
  };
}

describe("EC-MOB-23 the line stays clear of the list", () => {
  it("a second look before Safari has put the list back does not scroll the line away", () => {
    const p = phone(318, 65);
    clearAbove(p.text, p.el);
    expect(p.at()).toBe(261);
    clearAbove(p.text, p.el);
    clearAbove(p.text, p.el);
    expect(p.at()).toBe(261);
    p.settle(); // the visible part has moved, and the list has not followed yet
    clearAbove(p.text, p.el);
    expect(p.at()).toBe(261);
    p.render();
    clearAbove(p.text, p.el);
    expect(p.at()).toBe(261);
    expect(p.scrollBy).toHaveBeenCalledTimes(1);
  });
});
