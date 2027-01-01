import { createEditor } from "@satrain/core";
import { describe, expect, it } from "vitest";
import { beginMediaResize } from "../src/geometry/media-resize.ts";

const pointer = (type: string, pointerId: number, clientX: number): PointerEvent => {
  const e = new MouseEvent(type, { clientX, cancelable: true });
  Object.defineProperty(e, "pointerId", { value: pointerId });
  return e as PointerEvent; // as-ok: jsdom has no PointerEvent; the code reads only these fields
};

describe("resizing a picture by its side", () => {
  it("EC-DBX-73 a second finger neither moves nor ends it", () => {
    const editor = createEditor({ preset: "blocks" });
    const column = document.createElement("div");
    const figure = document.createElement("figure");
    column.append(figure);
    document.body.append(column);
    const shown = (): string => figure.style.getPropertyValue("--satrain-media-width");
    beginMediaResize(
      editor,
      { pos: 0, kind: "image", align: null, nodeSelected: true } as never, // as-ok: a stand-in, no document is changed
      figure,
      pointer("pointerdown", 1, 0),
    );
    window.dispatchEvent(pointer("pointermove", 2, 500));
    expect(shown()).toBe("");
    window.dispatchEvent(pointer("pointerup", 2, 500));
    window.dispatchEvent(pointer("pointermove", 1, 500));
    expect(shown()).toBe("100%");
    window.dispatchEvent(pointer("pointercancel", 1, 500));
    expect(shown()).toBe("");
    column.remove();
    editor.destroy();
  });
});
