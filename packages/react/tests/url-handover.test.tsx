import { build, type SatrainEditor } from "@satrain/core";
import { act, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Editor } from "../src/index.ts";
import { type Paste, UrlPasteMenu } from "../src/ui/url-tools.tsx";

let give: (paste: Paste | null) => void = () => undefined;
function Late(): React.JSX.Element {
  const [initial, setInitial] = useState<Paste | null>(null);
  give = setInitial;
  return <UrlPasteMenu initial={initial} />;
}
const menu = (): Element | null => document.querySelector<HTMLElement>(".satrain-url-menu");

describe("EC-EMB-11 an address pasted between the first drawing of its menu and its first listening", () => {
  it("is offered when it is handed over, and not when the page has changed since", async () => {
    let editor: SatrainEditor | undefined;
    render(
      <Editor
        preset="blocks"
        content={build.doc(build.p("https://example.com"))}
        onReady={(e) => (editor = e)}
      >
        <Late />
      </Editor>,
    );
    await screen.findByRole("textbox");
    await waitFor(() => expect(editor).toBeDefined());
    if (!editor) throw new Error("no editor");
    const e = editor;
    const paste = {
      url: "https://example.com",
      from: 1,
      to: 20,
      canEmbed: false,
      canBookmark: true,
    };
    expect(menu()).toBeNull();
    // No event: it was sent before anyone listened.
    act(() => give({ ...paste, version: e.version } as Paste));
    await waitFor(() => expect(menu()).not.toBeNull());
    act(() => e.tiptap.view.dispatch(e.tiptap.state.tr.insertText("x", 1)));
    await waitFor(() => expect(menu()).toBeNull());
    act(() => give({ ...paste, version: e.version - 1 } as Paste));
    await act(async () => {});
    expect(menu()).toBeNull();
  });
});
