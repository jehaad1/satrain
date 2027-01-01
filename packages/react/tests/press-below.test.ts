import type { SatrainEditor } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { attachRubberBandLater } from "../src/geometry/rubber-band-later.ts";

/** A press at `y` beside the text of a page (it ends at 100), before the code of the margin is here. */
function press(y: number, isEditable: boolean): ReturnType<typeof vi.fn> {
  const body = document.createElement("div");
  const dom = document.createElement("div");
  body.append(dom);
  document.body.append(body);
  dom.getBoundingClientRect = () => new DOMRect(0, 0, 600, 100);
  const focus = vi.fn();
  const page = { isMounted: true, isEditable, focus, tiptap: { view: { dom } } };
  const detach = attachRubberBandLater(
    page as unknown as SatrainEditor, // as-ok: only what a press asks for
    body,
    () => body,
  );
  const init = { bubbles: true, button: 0, clientX: 300, clientY: y, pointerId: 1 };
  body.dispatchEvent(new PointerEvent("pointerdown", init));
  body.dispatchEvent(new PointerEvent("pointerup", init));
  detach();
  return focus;
}

describe("EC-BHV-40 a press below the text of a page that has just opened", () => {
  afterEach(() => document.body.replaceChildren());

  it("gives the caret at once", () => {
    expect(press(400, true).mock.calls).toEqual([["end"]]);
  });

  it("does nothing yet when it was beside the text: the place is not known", () => {
    expect(press(50, true)).not.toHaveBeenCalled();
  });

  it("leaves the caret alone where the page is only read", () => {
    expect(press(400, false)).not.toHaveBeenCalled();
  });
});
