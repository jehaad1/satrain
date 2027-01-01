import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor, EditorContent, EditorProvider, StatusBar, useCreateEditor } from "../src/index.ts";

const doc = {
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text: "just three words" }] }],
};
const places = (): number => document.querySelectorAll("[data-satrain-portal]").length;

afterEach(() => vi.unstubAllGlobals());

describe("EC-RCT-10 an editor that opens does only what its first frame needs", () => {
  it("the place of menus is made in a quiet moment, not while the page is first drawn", async () => {
    const waiting = new Map<number, () => void>();
    let last = 0;
    vi.stubGlobal("requestIdleCallback", (task: () => void) => {
      waiting.set(++last, task);
      return last;
    });
    vi.stubGlobal("cancelIdleCallback", (id: number) => waiting.delete(id));
    const quiet = async (): Promise<void> => {
      await act(async () => {
        const tasks = [...waiting.values()];
        waiting.clear();
        for (const task of tasks) task();
      });
    };
    const first = render(<Editor preset="blocks" content={doc} bubble={false} />);
    await screen.findByRole("textbox");
    expect(places()).toBe(0);
    await expect
      .poll(async () => {
        await quiet();
        return places();
      })
      .toBe(1);
    first.unmount();
    expect(places()).toBe(0);
    // Gone before the quiet moment came: nothing is left behind.
    const second = render(<Editor preset="blocks" content={doc} bubble={false} />);
    await screen.findByRole("textbox");
    second.unmount();
    await quiet();
    expect(places()).toBe(0);
  });

  it("the words of an empty caption, which every block inherits, are said at once and in the language of the editor", () => {
    const said = (locale: "en" | "ar"): string | undefined => {
      const { container, unmount } = render(
        <Editor preset="blocks" locale={locale} content={doc} />,
      );
      const root = container.querySelector<HTMLElement>(".satrain-root");
      const words = root?.style.getPropertyValue("--satrain-caption-label");
      unmount();
      return words;
    };
    expect(said("en")).toBe('"Add a caption"');
    expect(said("ar")).toBe('"أضف تعليقا"');
  });

  it("the counts at the foot read the text once", async () => {
    let read = 0;
    function Page(): React.JSX.Element {
      const editor = useCreateEditor({ preset: "blocks", content: doc });
      vi.spyOn(editor, "getText").mockImplementation(() => {
        read++;
        return "just three words";
      });
      return (
        <EditorProvider editor={editor}>
          <EditorContent editor={editor} />
          <StatusBar />
        </EditorProvider>
      );
    }
    render(<Page />);
    expect(await screen.findByText("3 words")).toBeTruthy();
    expect(read).toBe(1);
  });
});
