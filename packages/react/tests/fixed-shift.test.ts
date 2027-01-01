// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createDragLook } from "../src/blocks/drag-look.ts";
import { fixedShift } from "../src/geometry/fixed-shift.ts";

/** On an iPhone with the keyboard open, everything fixed stands 60 px above the numbers the page reports. */
function pannedHost(): HTMLElement {
  const host = document.body.appendChild(document.createElement("div"));
  vi.spyOn(host, "getBoundingClientRect").mockReturnValue(new DOMRect(0, -60, 402, 714));
  return host;
}
afterEach(() => {
  document.body.replaceChildren();
});

describe("EC-MOB-12 what is drawn over a page that the keyboard has moved", () => {
  it("knows how far fixed things are from where they were asked to be", () => {
    expect(fixedShift(pannedHost())).toEqual({ x: -0, y: 60 });
    expect(fixedShift(document.body.appendChild(document.createElement("div"))).y).toBe(-0);
  });
  it("draws the drop line in the gap and the copy at the finger", () => {
    const host = pannedHost();
    const look = createDragLook(host, null, 1, false, true);
    look.aim({ left: 20, right: 300, top: 200, bottom: 200 });
    const [line, card] = [...host.children] as HTMLElement[];
    expect(line?.style.transform).toBe("translate(20px, 259px)");
    look.follow(100, 300);
    expect(card?.style.translate).toBe("114px 324px");
    look.end();
  });
});
