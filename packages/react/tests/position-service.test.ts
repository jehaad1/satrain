// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { createPositionService, type ViewLike } from "../src/geometry/position-service.ts";

afterEach(() => vi.restoreAllMocks());

const box = (left: number, top: number, width: number, height: number): DOMRect =>
  ({ left, top, right: left + width, bottom: top + height, width, height }) as DOMRect; // as-ok: what is read of it

/** A view whose selection has these boxes, as the browser gives them. */
function serviceWith(...boxes: readonly DOMRect[]): ReturnType<typeof createPositionService> {
  const dom = document.createElement("div");
  dom.textContent = "words";
  Object.defineProperty(Range.prototype, "getClientRects", {
    configurable: true,
    value: () => boxes,
  });
  const view: ViewLike = {
    dom,
    state: { doc: { content: { size: 9 } } },
    coordsAtPos: () => ({ left: 0, right: 0, top: 0, bottom: 0 }),
    domAtPos: () => ({ node: dom, offset: 0 }),
  };
  return createPositionService(() => view);
}

it("EC-OVL-31 the first line is the whole line, also where Safari gives a box for each word from the left", () => {
  const service = serviceWith(
    box(100, 10, 50, 20),
    box(150, 10, 80, 20),
    box(230, 12, 70, 18),
    box(60, 40, 240, 20),
  );
  expect(service.anchorRect(1, 9)).toMatchObject({ left: 100, right: 300, top: 10, bottom: 30 });
  expect(service.anchorRect(1, 9, "last-line")).toMatchObject({ left: 60, right: 300, top: 40 });
});

it("EC-OVL-31 a box around several lines is no part of the first one", () => {
  const service = serviceWith(box(100, 10, 50, 20), box(0, 0, 500, 200), box(20, 40, 90, 20));
  expect(service.anchorRect(1, 9)).toMatchObject({ left: 100, right: 150, top: 10, bottom: 30 });
});

it("EC-OVL-32 the bar stands over the middle of all lines, at the height of the first", () => {
  const service = serviceWith(box(300, 10, 200, 20), box(100, 40, 400, 20), box(100, 70, 50, 20));
  expect(service.anchorRect(1, 9, "over")).toMatchObject({
    left: 100,
    right: 500,
    top: 10,
    bottom: 30,
  });
});
