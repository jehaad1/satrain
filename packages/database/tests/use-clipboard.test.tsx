// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useClipboard } from "../src/ui/table/use-clipboard.ts";

const actions = {
  duplicate: vi.fn(),
  remove: vi.fn(),
  copyTo: vi.fn(),
  write: vi.fn(),
  paste: vi.fn(async () => null),
  pasting: null,
  cancelPaste: vi.fn(),
};
const clear = vi.fn();

function Table({ editable }: { readonly editable: boolean }): React.JSX.Element {
  const [scroller, setScroller] = useState<HTMLElement | null>(null);
  const clipboard = useClipboard(scroller, {
    actions,
    editable,
    picked: [],
    range: { top: 0, left: 0, bottom: 0, right: 0 },
    rows: [],
    fields: [],
    clear,
    onPasted: () => undefined,
    attach: null,
  });
  return (
    <div ref={setScroller} {...clipboard}>
      <button type="button" data-cell="0:0">
        cell
      </button>
      <input />
    </div>
  );
}

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});
const draw = (editable = true): Promise<void> =>
  act(async () => root.render(<Table editable={editable} />));
const focus = (selector: string): void => host.querySelector<HTMLElement>(selector)?.focus();
/** What a browser sends, and whether anybody around the table heard of it. */
function send(type: "copy" | "cut" | "paste", at: Element): { event: Event; heard: boolean } {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", { value: { files: [], getData: () => "a" } });
  const hear = vi.fn();
  document.body.addEventListener(type, hear);
  at.dispatchEvent(event);
  document.body.removeEventListener(type, hear);
  return { event, heard: hear.mock.calls.length > 0 };
}

describe("EC-DBX-134 copy, cut and paste with a cell in focus", () => {
  it("work once when the browser sends them to the cell", async () => {
    await draw();
    focus("button");
    for (const type of ["copy", "cut", "paste"] as const)
      send(type, host.querySelector("button") ?? host);
    expect(actions.copyTo).toHaveBeenCalledTimes(2);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(actions.paste).toHaveBeenCalledTimes(1);
  });

  it("work when it sends them to the selected text of the page (Firefox), and that text does not get them", async () => {
    await draw();
    const words = document.body.appendChild(document.createElement("p"));
    focus("button");
    for (const type of ["copy", "cut", "paste"] as const) {
      const { event, heard } = send(type, words);
      expect(event.defaultPrevented, type).toBe(true);
      expect(heard, type).toBe(false);
    }
    expect(actions.copyTo).toHaveBeenCalledTimes(2);
    expect(clear).toHaveBeenCalledTimes(1);
    expect(actions.paste).toHaveBeenCalledTimes(1);
  });

  it("are left alone while no cell has the focus, in a field, and for a paste into a table to read", async () => {
    await draw();
    expect(send("copy", document.body).heard).toBe(true);
    focus("input");
    expect(send("paste", document.body).heard).toBe(true);
    await draw(false);
    focus("button");
    expect(send("paste", document.body).heard).toBe(true);
    expect(actions.copyTo).not.toHaveBeenCalled();
    expect(actions.paste).not.toHaveBeenCalled();
  });
});
