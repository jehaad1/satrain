import { act, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { raisePortalHost, resolvePortalHost } from "../src/geometry/portal-host.ts";
import { Editor } from "../src/index.ts";
import { Overlay } from "../src/ui/overlay.tsx";

describe("EC-OVL-06 a dialog of the page switches off everything beside it", () => {
  const make = () => {
    const root = document.createElement("div");
    document.body.append(root);
    return { root, host: resolvePortalHost(root) };
  };

  it("also the overlays that were there already: they can be used again when the editor opens one", () => {
    const { root, host } = make();
    host.element.setAttribute("inert", "");
    host.element.setAttribute("aria-hidden", "true");
    raisePortalHost(host, root);
    expect(host.element.inert).toBe(false);
    expect(host.element.hasAttribute("aria-hidden")).toBe(false);
  });

  it("those of an editor that is switched off itself stay off", () => {
    const { root, host } = make();
    for (const el of [root, host.element]) {
      el.setAttribute("inert", "");
      el.setAttribute("aria-hidden", "true");
    }
    raisePortalHost(host, root);
    expect(host.element.hasAttribute("inert")).toBe(true);
    expect(host.element.getAttribute("aria-hidden")).toBe("true");
  });
});

function Own(): React.JSX.Element {
  const [at, setAt] = useState<HTMLElement | null>(null);
  const [open, setOpen] = useState(true);
  return (
    <span ref={setAt}>
      <Overlay
        open={open && at !== null}
        anchor={at}
        className="of-the-host"
        onDismiss={() => setOpen(false)}
      >
        here
      </Overlay>
    </span>
  );
}

describe("EC-BHV-18 a press inside a foreign frame", () => {
  it("closes the overlay also where the browser names the frame only after the window has lost the focus (Firefox)", async () => {
    render(
      <Editor preset="blocks" blocks>
        <Own />
      </Editor>,
    );
    await screen.findByText("here");
    const frame = document.createElement("iframe");
    document.body.append(frame);
    await act(async () => {
      window.dispatchEvent(new Event("blur")); // the page itself is still the active one
      frame.tabIndex = 0;
      frame.focus();
    });
    expect(document.activeElement).toBe(frame);
    await waitFor(() => expect(screen.queryByText("here")).toBeNull());
    frame.remove();
  });
});
