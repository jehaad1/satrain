import { describe, expect, it } from "vitest";
import { createViewportStore, NO_VIEWPORT, readViewport } from "../src/index.ts";

/** A window double with a controllable visual viewport. */
function fakeWindow(init: { inner: number; height: number; offsetTop?: number; scale?: number }) {
  const target = (): EventTarget & Record<string, number> => {
    const t = new EventTarget() as EventTarget & Record<string, number>;
    return t;
  };
  const vv = Object.assign(target(), {
    height: init.height,
    offsetTop: init.offsetTop ?? 0,
    scale: init.scale ?? 1,
  });
  const win = Object.assign(target(), { innerHeight: init.inner, visualViewport: vv });
  return { win: win as unknown as Window, vv, raw: win };
}

describe("EC-POS-07 · visual viewport (keyboard inset, pinch zoom)", () => {
  it("reports the covered strip as the keyboard inset and nothing without a visualViewport", () => {
    const { win } = fakeWindow({ inner: 800, height: 500 });
    expect(readViewport(win)).toEqual({
      keyboardInset: 300,
      keyboard: true,
      scale: 1,
      height: 500,
    });
    const bare = { innerHeight: 700, visualViewport: null } as unknown as Window;
    expect(readViewport(bare)).toEqual({ ...NO_VIEWPORT, height: 700 });
  });

  it("subtracts the viewport's own scroll offset and never goes negative", () => {
    expect(
      readViewport(fakeWindow({ inner: 800, height: 500, offsetTop: 100 }).win).keyboardInset,
    ).toBe(200);
    expect(readViewport(fakeWindow({ inner: 800, height: 900 }).win).keyboardInset).toBe(0);
  });

  it("EC-MOB-16 the keyboard is open also after Safari has moved the page over it; its bars are not a keyboard", () => {
    const moved = readViewport(fakeWindow({ inner: 714, height: 384, offsetTop: 330 }).win);
    expect(moved).toMatchObject({ keyboardInset: 0, keyboard: true });
    expect(readViewport(fakeWindow({ inner: 800, height: 720 }).win).keyboard).toBe(false);
    expect(readViewport(fakeWindow({ inner: 800, height: 400, scale: 2 }).win).keyboard).toBe(
      false,
    );
  });

  it("EC-MOB-30 in a frame of the same origin the keyboard of the page around it counts, as far as it covers the frame", () => {
    const page = fakeWindow({ inner: 714, height: 714 });
    const box = { bottom: 796 };
    const frame = {
      ownerDocument: { defaultView: Object.assign(page.raw, { scrollY: 0 }) },
      getBoundingClientRect: () => box,
    };
    const inner = fakeWindow({ inner: 478, height: 478 });
    Object.assign(inner.raw, { frameElement: frame });
    const store = createViewportStore(inner.win);
    let calls = 0;
    const off = store.subscribe(() => calls++);
    expect(store.get()).toMatchObject({ keyboardInset: 0, keyboard: false, height: 478 });
    // What Safari said with its keyboard open: the page moved by 336, and boxes count from the top of what is visible.
    Object.assign(page.vv, { height: 384, offsetTop: 330, pageTop: 336 });
    Object.assign(page.raw, { scrollY: 336 });
    box.bottom = 460;
    page.vv.dispatchEvent(new Event("scroll"));
    expect(calls).toBe(1);
    expect(store.get()).toMatchObject({ keyboardInset: 76, keyboard: true, height: 402 });
    box.bottom = 300; // scrolled until the whole frame stands above the keyboard
    page.raw.dispatchEvent(new Event("scroll"));
    expect(store.get()).toMatchObject({ keyboardInset: 0, keyboard: true, height: 478 });
    off();
    page.vv.dispatchEvent(new Event("resize"));
    expect(calls).toBe(2);
  });

  it("pinch zoom is not a keyboard", () => {
    const state = readViewport(fakeWindow({ inner: 800, height: 400, scale: 2 }).win);
    expect(state.keyboardInset).toBe(0);
    expect(state.scale).toBe(2);
  });

  it("the store notifies on resize/scroll and keeps snapshots referentially stable until something changes", () => {
    const { win, vv } = fakeWindow({ inner: 800, height: 800 });
    const store = createViewportStore(win);
    const first = store.get();
    expect(store.get()).toBe(first);
    let calls = 0;
    const off = store.subscribe(() => calls++);
    vv.height = 450;
    vv.dispatchEvent(new Event("resize"));
    expect(calls).toBe(1);
    const second = store.get();
    expect(second).not.toBe(first);
    expect(second.keyboardInset).toBe(350);
    vv.dispatchEvent(new Event("scroll"));
    expect(calls).toBe(2);
    expect(store.get()).toBe(second);
    off();
    vv.dispatchEvent(new Event("resize"));
    expect(calls).toBe(2);
  });
});
