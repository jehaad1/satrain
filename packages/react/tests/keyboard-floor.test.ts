import { describe, expect, it, vi } from "vitest";
import { followLayoutEdge } from "../src/geometry/keyboard-floor.ts";

describe("EC-MOB-16 · the floor under the docked bar", () => {
  it("lies at the lower edge of the layout whatever it is placed against, also after the page has moved", () => {
    const root = document.body.appendChild(document.createElement("div"));
    const floor = root.appendChild(document.createElement("div"));
    // The page has things above the editor, and no box around the floor is positioned: it counts from the page.
    let page = 0;
    const top = (): number => page + Number.parseFloat(floor.style.top);
    vi.spyOn(root, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, page + 252, 390, 2000),
    );
    vi.spyOn(floor, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, top(), 390, 0),
    );
    const stop = followLayoutEdge(floor, root, window);
    const edge = top();
    expect(edge).toBe(window.innerHeight - 36);
    page = -120;
    window.dispatchEvent(new Event("scroll"));
    expect(top()).toBe(edge);
    stop();
    page = -200;
    window.dispatchEvent(new Event("scroll"));
    expect(top()).toBe(edge - 80);
    const under = followLayoutEdge(floor, root, window, 0); // the dimmed one of a sheet begins at the edge itself
    expect(top()).toBe(window.innerHeight);
    under();
    root.remove();
  });
});
