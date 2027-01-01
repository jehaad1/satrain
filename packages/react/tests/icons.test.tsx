import { act, render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { FIRST_ICONS, Icon as FirstIcon } from "../src/ui/icon.tsx";
import { MORE_ICONS } from "../src/ui/more-icons.ts";

const d = (el: HTMLElement): string | null | undefined =>
  el.querySelector("path")?.getAttribute("d");

/** The drawing as it is written: strokes, then after a `|` what is filled. */
const drawn = (el: HTMLElement): string => {
  const part = (paths: string): string => el.querySelector(paths)?.getAttribute("d") ?? "";
  const filled = part("path[fill]");
  return `${part("path:not([fill])")}${filled && `|${filled}`}`;
};

describe("icons", () => {
  it("draws a host's own button at first paint as soon as the other drawings are here", async () => {
    const { container } = render(<FirstIcon name="table" />);
    await act(() => import("../src/i18n/more.ts"));
    expect(d(container)).toBe(MORE_ICONS.table);
  });

  it("the public icon draws every name at once, and no name is in both sets", async () => {
    const { Icon, ICON_PATHS } = await import("../src/ui/icons.tsx");
    const names = Object.keys(ICON_PATHS) as (keyof typeof ICON_PATHS)[]; // as-ok: its own keys
    expect(names).toHaveLength(Object.keys(FIRST_ICONS).length + Object.keys(MORE_ICONS).length);
    for (const name of names) {
      const { container, unmount } = render(<Icon name={name} />);
      expect(drawn(container)).toBe(ICON_PATHS[name]);
      unmount();
    }
  });
});
