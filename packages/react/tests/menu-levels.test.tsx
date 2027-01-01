import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { Editor, EditorProvider, Menu, type MenuEntry, useCreateEditor } from "../src/index.ts";
import { headsFor } from "../src/ui/menu-rows.ts";

const items: readonly MenuEntry[] = [
  {
    id: "turn",
    label: "Turn into",
    children: [
      { id: "h1", label: "Heading 1" },
      { id: "more", label: "Others", children: [{ id: "quote", label: "Quote" }] },
    ],
  },
  { id: "copy", label: "Copy" },
];

function Harness({
  onSelect,
  onClose,
}: {
  onSelect?: (id: string) => void;
  onClose?: () => void;
}): React.JSX.Element {
  const editor = useCreateEditor({ preset: "mini" });
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  return (
    <EditorProvider editor={editor}>
      <button type="button" ref={setAnchor}>
        anchor
      </button>
      <Editor editor={editor} />
      <Menu
        open
        anchor={anchor}
        label="Block"
        items={items}
        onSelect={onSelect ?? (() => undefined)}
        onDismiss={() => onClose?.()}
      />
    </EditorProvider>
  );
}

const row = (name: string) => screen.findByRole("menuitem", { name });

describe("EC-OVL-33 a list opens beside its row", () => {
  it("the first list stays, the row says that its list is open, and the choice reaches the menu", async () => {
    const chosen = vi.fn();
    render(<Harness onSelect={chosen} />);
    const user = userEvent.setup();
    const turn = await row("Turn into");
    expect(turn.getAttribute("aria-haspopup")).toBe("menu");
    await user.click(turn);
    await row("Heading 1");
    expect(turn.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("menuitem", { name: "Copy" })).toBeDefined();
    await user.click(await row("Others"));
    await user.click(await row("Quote"));
    expect(chosen).toHaveBeenCalledWith("quote");
  });

  it("the arrow toward the side opens it, the other one goes back to the row, Escape closes one at a time", async () => {
    const closed = vi.fn();
    render(<Harness onClose={closed} />);
    const user = userEvent.setup();
    await row("Turn into");
    await user.keyboard("{Home}{ArrowRight}");
    await row("Heading 1");
    await waitFor(() => expect(screen.getAllByRole("menu")).toHaveLength(2));
    await user.keyboard("{ArrowLeft}");
    await waitFor(() => expect(screen.queryByRole("menuitem", { name: "Heading 1" })).toBeNull());
    expect(closed).not.toHaveBeenCalled();
    await user.keyboard("{ArrowRight}");
    await row("Heading 1");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menuitem", { name: "Heading 1" })).toBeNull());
    expect(closed).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(closed).toHaveBeenCalled();
  });

  it("a pointer that rests on the row opens it, another row closes it", async () => {
    render(<Harness />);
    const turn = await row("Turn into");
    const mouse = { clientX: 10, clientY: 10 };
    act(() => void fireEvent.mouseMove(turn, mouse));
    await row("Heading 1");
    const copy = await row("Copy");
    act(() => void fireEvent.mouseMove(copy, { ...mouse, clientY: 60 }));
    await waitFor(() => expect(screen.queryByRole("menuitem", { name: "Heading 1" })).toBeNull());
  });

  it("the way to the list may go over other rows, on both sides", () => {
    const list = { left: 200, right: 400, top: 0, bottom: 300 } as DOMRect; // as-ok: what is read of it
    const from = { x: 100, y: 50 };
    expect(headsFor(from, { x: 150, y: 120 }, list)).toBe(true);
    expect(headsFor(from, { x: 105, y: 120 }, list)).toBe(false);
    expect(headsFor(from, { x: 90, y: 50 }, list)).toBe(false);
    const other = { left: -300, right: 0, top: 0, bottom: 300 } as DOMRect; // as-ok: what is read of it
    expect(headsFor(from, { x: 50, y: 120 }, other)).toBe(true);
    expect(headsFor(from, { x: 150, y: 60 }, other)).toBe(false);
  });
});
