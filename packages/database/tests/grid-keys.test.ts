import { describe, expect, it, vi } from "vitest";
import type { Field, Row } from "../src/model.ts";
import { type GridKeys, onGridKey } from "../src/ui/table/use-grid-keys.ts";

const row: Row = { id: "r1", values: {}, position: "a0" } as unknown as Row; // as-ok: only its presence matters

function press(key: string, code: string, type: Field["type"], ctrlKey = false) {
  const keys = { rate: vi.fn(), fillDown: vi.fn(), pickAll: vi.fn(), edit: vi.fn() };
  const at = { row: 0, col: 0 };
  const event = {
    key,
    code,
    ctrlKey,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    nativeEvent: { isComposing: false },
    target: { closest: () => null },
    preventDefault: vi.fn(),
  };
  onGridKey(
    event as unknown as React.KeyboardEvent, // as-ok: the parts of the event that are read
    {
      ...keys,
      editing: false,
      active: at,
      head: at,
      dims: { rows: 3, cols: 3 },
      row,
      field: { id: "f", name: "F", type },
      writable: () => true,
    } as unknown as GridKeys, // as-ok: what these keys act on
  );
  return { ...keys, prevented: event.preventDefault.mock.calls.length > 0 };
}

describe("the keys of the table on an Arabic keyboard (EC-DBX-124)", () => {
  it("stars are given with either kind of digits", () => {
    expect(press("3", "Digit3", "rating").rate).toHaveBeenCalledWith(row, 3);
    expect(press("٣", "Digit3", "rating").rate).toHaveBeenCalledWith(row, 3);
    for (const key of ["x", ",", "%", "-"]) {
      const { rate, prevented } = press(key, "KeyX", "rating");
      expect(rate, key).not.toHaveBeenCalled();
      expect(prevented, key).toBe(false);
    }
  });

  it("Ctrl with a letter goes by the key where the letter is another script's", () => {
    expect(press("ي", "KeyD", "text", true).fillDown).toHaveBeenCalledOnce();
    expect(press("ش", "KeyA", "text", true).pickAll).toHaveBeenCalledOnce();
    // A Latin layout says which letter it is: on AZERTY the A stands where Q does.
    expect(press("a", "KeyQ", "text", true).pickAll).toHaveBeenCalledOnce();
    expect(press("q", "KeyA", "text", true).pickAll).not.toHaveBeenCalled();
    expect(press("ي", "KeyD", "text").edit).toHaveBeenCalledWith("ي");
  });
});
