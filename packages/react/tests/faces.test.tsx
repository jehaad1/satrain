import type { PresenceUser, SatrainEditor } from "@satrain/core";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useFaces } from "../src/ui/sync-status.tsx";

const person = (id: string, offset: number | null): PresenceUser => ({
  id,
  name: id,
  color: "#0174e0",
  selection:
    offset === null ? null : { start: { blockId: "one", offset }, end: { blockId: "one", offset } },
});

describe("EC-SYN-59 · the faces above a page in which many people write", () => {
  it("are drawn again when somebody comes, goes or leaves the text, and not with every letter", () => {
    let now: readonly PresenceUser[] = [person("omar", 0), person("sara", 0)];
    const listeners = new Set<() => void>();
    const users = {
      getSnapshot: () => now,
      subscribe: (cb: () => void) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
    };
    const editor = { sync: { presence: { users } } } as unknown as SatrainEditor;
    const say = (next: readonly PresenceUser[]): void =>
      act(() => {
        now = next;
        for (const listener of listeners) listener();
      });
    let drawn = 0;
    const { result } = renderHook(() => {
      drawn++;
      return useFaces(editor);
    });
    const before = drawn;
    for (let i = 1; i < 50; i++) say([person("omar", i), person("sara", i * 2)]);
    expect(drawn).toBe(before);
    say([person("omar", 50), person("sara", null)]);
    expect(result.current.map((p) => p.selection === null)).toEqual([false, true]);
    say([person("omar", 51)]);
    expect(result.current.map((p) => p.name)).toEqual(["omar"]);
  });
});
