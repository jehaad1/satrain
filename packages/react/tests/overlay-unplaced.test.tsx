import { act, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Editor } from "../src/index.ts";
import { Overlay } from "../src/ui/overlay.tsx";

function Own(): React.JSX.Element {
  const [at, setAt] = useState<HTMLElement | null>(null);
  return (
    <span ref={setAt}>
      <Overlay open={at !== null} anchor={at} className="of-the-host">
        here
      </Overlay>
    </span>
  );
}

describe("EC-OVL-14 · an overlay before it has its place", () => {
  it("is never seen, whatever its class is", async () => {
    const states: string[] = [];
    const watch = new MutationObserver(() => {
      const el = document.querySelector<HTMLElement>(".of-the-host");
      if (el) states.push(`${el.hasAttribute("data-ready")} ${el.style.opacity || "seen"}`);
    });
    watch.observe(document.body, { childList: true, subtree: true, attributes: true });
    render(
      <Editor preset="blocks" blocks>
        <Own />
      </Editor>,
    );
    const el = await screen.findByText("here");
    if (!el.hasAttribute("data-ready")) expect(el.style.opacity).toBe("0");
    await waitFor(() => expect(el.hasAttribute("data-ready")).toBe(true));
    await act(async () => {});
    watch.disconnect();
    expect(el.style.opacity).toBe("");
    expect(states).not.toContain("false seen");
    expect(states).toContain("false 0");
  });
});
