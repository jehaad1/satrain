// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { followPress, type PressDrag, swallowClick } from "../src/ui/press-drag.ts";

const fire = (type: string, x = 0, y = 0): Event => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, { clientX: x, clientY: y });
  window.dispatchEvent(e);
  return e;
};
const esc = (): KeyboardEvent => {
  const e = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  document.body.dispatchEvent(e);
  return e;
};
const press = (pointerType: string, more: Partial<PressDrag> = {}) => {
  const onMove = vi.fn();
  const onEnd = vi.fn();
  followPress(window, { clientX: 0, clientY: 0, pointerType }, { onMove, onEnd, ...more });
  return { onMove, onEnd };
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("followPress", () => {
  it("the mouse drags after five pixels; less is a click", () => {
    const click = press("mouse");
    fire("pointermove", 4, 0);
    fire("pointerup", 4, 0);
    expect(click.onMove).not.toHaveBeenCalled();
    expect(click.onEnd).toHaveBeenCalledWith({ moved: false, apply: true });
    const drag = press("mouse");
    fire("pointermove", 9, 0);
    fire("pointerup", 9, 0);
    expect(drag.onMove).toHaveBeenCalledWith({ x: 9, y: 0 });
    expect(drag.onEnd).toHaveBeenCalledWith({ moved: true, apply: true });
  });

  it("EC-DBX-90 the release after Esc opens nothing, however late it comes; the next click does", () => {
    const opened = vi.fn();
    document.body.addEventListener("click", opened);
    const click = (): boolean =>
      document.body.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    press("mouse");
    fire("pointermove", 9, 0);
    esc();
    vi.advanceTimersByTime(2000);
    fire("pointerup", 9, 0);
    click();
    expect(opened).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    click();
    expect(opened).toHaveBeenCalledTimes(1);
    press("mouse"); // nothing was dragged: it stays a click
    esc();
    fire("pointerup", 0, 0);
    click();
    expect(opened).toHaveBeenCalledTimes(2);
    document.body.removeEventListener("click", opened);
  });

  it("EC-DBX-85 the click of a finger comes late and is still the drag's; the next press is not", () => {
    const flag = { current: false };
    swallowClick(window, flag);
    vi.advanceTimersByTime(400);
    expect(flag.current).toBe(true);
    document.body.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(flag.current).toBe(true); // everyone who listens still sees it
    vi.advanceTimersByTime(1);
    expect(flag.current).toBe(false);
    swallowClick(window, flag);
    fire("pointerdown");
    expect(flag.current).toBe(false);
    swallowClick(window, flag); // no click ever comes
    vi.advanceTimersByTime(1000);
    expect(flag.current).toBe(false);
  });

  it("a swiping finger scrolls: the press is given up and scrolling is never blocked", () => {
    const swipe = press("touch");
    expect(fire("touchmove").defaultPrevented).toBe(false);
    fire("pointermove", 0, 20);
    expect(swipe.onEnd).toHaveBeenCalledWith({ moved: false, apply: false });
    vi.advanceTimersByTime(1000);
    fire("pointermove", 0, 60);
    expect(swipe.onMove).not.toHaveBeenCalled();
    expect(fire("touchmove").defaultPrevented).toBe(false);
  });

  it("a resting finger drags, and scrolling waits until it lifts", () => {
    const hold = press("touch");
    vi.advanceTimersByTime(400);
    expect(fire("touchmove").defaultPrevented).toBe(true);
    fire("pointermove", 0, 30);
    expect(hold.onMove).toHaveBeenCalledWith({ x: 0, y: 30 });
    fire("pointerup", 0, 30);
    expect(hold.onEnd).toHaveBeenCalledWith({ moved: true, apply: true });
    expect(fire("touchmove").defaultPrevented).toBe(false);
  });

  it("a finger drags a handle at once", () => {
    const grip = press("touch", { handle: true });
    fire("pointermove", 10, 0);
    expect(grip.onMove).toHaveBeenCalledTimes(1);
    fire("pointercancel");
    expect(grip.onEnd).toHaveBeenCalledWith({ moved: true, apply: false });
  });

  it("Esc cancels and goes no further", () => {
    const drag = press("mouse");
    const outer = vi.fn();
    document.body.addEventListener("keydown", outer);
    fire("pointermove", 20, 0);
    expect(esc().defaultPrevented).toBe(true);
    expect(outer).not.toHaveBeenCalled();
    expect(drag.onEnd).toHaveBeenCalledWith({ moved: true, apply: false });
    fire("pointerup", 20, 0);
    expect(drag.onEnd).toHaveBeenCalledTimes(1);
    esc();
    expect(outer).toHaveBeenCalledTimes(1); // released: the key is the page's again
    document.body.removeEventListener("keydown", outer);
  });

  it("a release between two frames lands where the pointer is", () => {
    const onFrame = vi.fn();
    press("mouse", { onFrame });
    fire("pointermove", 10, 0);
    fire("pointermove", 90, 0);
    fire("pointerup", 90, 0);
    expect(onFrame).toHaveBeenLastCalledWith({ x: 90, y: 0 }, 0);
  });

  it("the release counts as the last move: an engine may have skipped the moves before it", () => {
    const onFrame = vi.fn();
    const drag = press("mouse", { onFrame });
    fire("pointermove", 10, 0);
    fire("pointerup", 90, 5);
    expect(drag.onMove).toHaveBeenLastCalledWith({ x: 90, y: 5 });
    expect(onFrame).toHaveBeenLastCalledWith({ x: 90, y: 5 }, 0);
    const skipped = press("mouse");
    fire("pointerup", 90, 0);
    expect(skipped.onEnd).toHaveBeenCalledWith({ moved: true, apply: true });
    // A finger that lifts far away without having rested was a swipe, reported once.
    const swipe = press("touch");
    fire("pointerup", 0, 90);
    expect(swipe.onEnd.mock.calls).toEqual([[{ moved: false, apply: false }]]);
  });

  it("EC-DBX-72 counts the rest of a finger by the events' own times when the page was too busy for the timer", () => {
    const onStart = vi.fn();
    const onEnd = vi.fn();
    followPress(
      window,
      { clientX: 0, clientY: 0, pointerType: "touch", timeStamp: 1 },
      { onStart, onEnd },
    );
    // 400 ms after the press, and the timer of 350 ms has not run yet.
    const move = new MouseEvent("pointermove", { clientX: 0, clientY: 30 });
    Object.defineProperty(move, "timeStamp", { value: 401 });
    window.dispatchEvent(move);
    expect(onEnd).not.toHaveBeenCalled();
    expect(onStart).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new MouseEvent("pointerup", { clientX: 0, clientY: 30 }));
    expect(onEnd).toHaveBeenCalledWith({ moved: true, apply: true });
  });

  it("EC-DBX-73 the last move of the finger before, or a second finger, is not this press", () => {
    const onMove = vi.fn();
    const onEnd = vi.fn();
    const from = (type: string, pointerId: number, x: number): void => {
      const e = new MouseEvent(type, { clientX: x, clientY: 0 });
      Object.defineProperty(e, "pointerId", { value: pointerId });
      window.dispatchEvent(e);
    };
    followPress(
      window,
      { clientX: 0, clientY: 0, pointerType: "touch", pointerId: 3 },
      { onMove, onEnd },
    );
    from("pointermove", 2, 200);
    from("pointerup", 2, 200);
    from("pointercancel", 2, 200);
    expect(onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(400);
    from("pointermove", 3, 30);
    from("pointerup", 3, 30);
    expect(onMove).toHaveBeenCalledWith({ x: 30, y: 0 });
    expect(onEnd).toHaveBeenCalledWith({ moved: true, apply: true });
  });

  describe("EC-DBX-78 a page too busy to be asked whether a touch scrolls it", () => {
    const touch = (type: string, x: number): void => {
      const e = new Event(type, { bubbles: true });
      Object.assign(e, { changedTouches: [{ clientX: x, clientY: 0 }] });
      document.body.dispatchEvent(e);
    };
    const held = () => {
      const onMove = vi.fn();
      const onEnd = vi.fn();
      const target = document.body;
      followPress(
        window,
        { clientX: 0, clientY: 0, pointerType: "touch", target },
        { onMove, onEnd },
      );
      return { onMove, onEnd };
    };

    it("a finger that has rested drags on after the browser took its pointer away", () => {
      const { onMove, onEnd } = held();
      vi.advanceTimersByTime(400);
      fire("pointermove", 30, 0);
      fire("pointercancel");
      expect(onEnd).not.toHaveBeenCalled();
      touch("touchmove", 60);
      expect(onMove).toHaveBeenLastCalledWith({ x: 60, y: 0 });
      touch("touchend", 80);
      expect(onMove).toHaveBeenLastCalledWith({ x: 80, y: 0 });
      expect(onEnd).toHaveBeenCalledTimes(1);
      expect(onEnd).toHaveBeenCalledWith({ moved: true, apply: true });
      touch("touchmove", 90);
      expect(onMove).toHaveBeenCalledTimes(3);
    });

    it("a finger that did not rest, a touch the system ends, and Esc still cancel", () => {
      const swipe = held();
      fire("pointercancel");
      expect(swipe.onEnd).toHaveBeenCalledWith({ moved: false, apply: false });
      const taken = held();
      vi.advanceTimersByTime(400);
      fire("pointermove", 30, 0);
      fire("pointercancel");
      touch("touchcancel", 30);
      expect(taken.onEnd).toHaveBeenCalledWith({ moved: true, apply: false });
      const left = held();
      vi.advanceTimersByTime(400);
      fire("pointermove", 30, 0);
      fire("pointercancel");
      esc();
      touch("touchend", 60);
      expect(left.onEnd).toHaveBeenCalledTimes(1);
      expect(left.onEnd).toHaveBeenCalledWith({ moved: true, apply: false });
    });

    it("a swipe that is older than the timer is a scroll, though the timer ran first", () => {
      const onStart = vi.fn();
      const onEnd = vi.fn();
      followPress(
        window,
        { clientX: 0, clientY: 0, pointerType: "touch", timeStamp: 1 },
        { onStart, onEnd },
      );
      vi.advanceTimersByTime(400);
      const move = new MouseEvent("pointermove", { clientX: 0, clientY: 30 });
      Object.defineProperty(move, "timeStamp", { value: 60 });
      window.dispatchEvent(move);
      expect(onStart).not.toHaveBeenCalled();
      expect(onEnd).toHaveBeenCalledWith({ moved: false, apply: false });
    });
  });
});
