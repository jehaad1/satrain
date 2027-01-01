// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Editor } from "../src/index.ts";
import { HeldKeys } from "../src/lazy/held-keys.tsx";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const wants = { key: () => false, pointer: true };

it("EC-HND-13 a part that follows the pointer is shown where the pointer is, not where it was while the code loaded", async () => {
  const seen: number[] = [];
  const page = (waiting: boolean) => (
    <Editor preset="blocks">{waiting ? <HeldKeys wants={wants} /> : null}</Editor>
  );
  const { rerender, unmount } = render(page(true));
  await act(() => vi.advanceTimersByTimeAsync(50));
  const onMove = (e: PointerEvent): void => void seen.push(e.clientY);
  document.addEventListener("pointermove", onMove);
  const move = (clientY: number): void =>
    void document.body.dispatchEvent(new PointerEvent("pointermove", { clientY, bubbles: true }));
  move(100);
  rerender(page(false)); // the part is here
  move(200); // and the pointer goes on before its last place is played again
  await act(() => vi.advanceTimersByTimeAsync(50));
  expect(seen.length).toBeGreaterThan(2);
  expect(new Set(seen.slice(1))).toEqual(new Set([200]));
  document.removeEventListener("pointermove", onMove);
  unmount();
});
