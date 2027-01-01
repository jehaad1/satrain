import { build, createEditor } from "@satrain/core";
import { act, render } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { Editor } from "../src/index.ts";

describe("<Editor editor={mine}>", () => {
  it("draws the editor it was given and leaves its life to the host", async () => {
    const onReady = vi.fn();
    const mine = createEditor({ content: build.doc(build.p(build.text("Mine"))) });
    const view = render(
      <StrictMode>
        <Editor editor={mine} onReady={onReady} mode="readOnly" />
      </StrictMode>,
    );
    await act(async () => undefined);
    expect(view.container.textContent).toContain("Mine");
    // No second editor is made, so nobody announces one, and the options stay unread as documented.
    expect(onReady).not.toHaveBeenCalled();
    expect(mine.mode).toBe("edit");
    view.unmount();
    await act(() => new Promise((done) => setTimeout(done, 5)));
    expect(mine.isDestroyed).toBe(false);
    expect(mine.isMounted).toBe(false);
    mine.destroy();
  });
});
