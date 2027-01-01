import { act, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { visibleDrift, visibleEnd } from "../src/geometry/fixed-shift.ts";
import { loadFloating } from "../src/geometry/floating.ts";
import { useAnchored } from "../src/geometry/use-anchored.ts";

/** An open keyboard: 700 of 1200 px are visible, and the visible part has moved down by 350. */
function keyboard(safari: boolean): void {
  const moved = 350;
  vi.stubGlobal("innerHeight", safari ? 1078 : 700);
  // How the library that places overlays knows Safari.
  vi.stubGlobal("CSS", {
    ...CSS,
    supports: (name: string) => safari && name.startsWith("-webkit-"),
  });
  Object.defineProperty(document.documentElement, "clientHeight", {
    configurable: true,
    value: 1200,
  });
  vi.stubGlobal(
    "visualViewport",
    Object.assign(new EventTarget(), {
      width: 900,
      height: 700,
      scale: 1,
      offsetLeft: 0,
      offsetTop: moved,
      pageLeft: 0,
      // Safari counts the move in `scrollY` too, and measures boxes from the visible part.
      pageTop: safari ? 0 : moved,
    }),
  );
}

function Probe({ anchor }: { readonly anchor: { getBoundingClientRect(): DOMRect } }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const pos = useAnchored(anchor, el, { offset: 6 });
  return <div ref={setEl} data-y={pos.ready ? pos.y : "none"} />;
}

async function placedAt(top: number): Promise<number> {
  const anchor = { getBoundingClientRect: () => new DOMRect(100, top, 40, 20) };
  const view = render(<Probe anchor={anchor} />);
  await act(async () => {
    await loadFloating();
    await new Promise((r) => setTimeout(r, 30));
  });
  return Number(view.container.querySelector("div")?.getAttribute("data-y"));
}

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document.documentElement, "clientHeight");
});

describe("EC-MOB-34 a popover while the keyboard is up", () => {
  it("knows how far Safari has moved the visible part, and where that ends", () => {
    keyboard(true);
    expect([visibleDrift(window).y, visibleEnd(window)]).toEqual([350, 700]);
    keyboard(false);
    expect([visibleDrift(window).y, visibleEnd(window)]).toEqual([0, 1050]);
  });

  it("is drawn beside its words in Safari, above the docked bar", async () => {
    keyboard(true);
    expect(await placedAt(300)).toBe(300 + 20 + 6 + 350);
  });
});
