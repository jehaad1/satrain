import { build, type SatrainEditor, type Uploader } from "@satrain/core";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Editor } from "../src/index.ts";

const wait = (ms = 150): Promise<void> => act(() => new Promise<void>((ok) => setTimeout(ok, ms)));
async function open(props: Partial<React.ComponentProps<typeof Editor>>): Promise<SatrainEditor> {
  let editor: SatrainEditor | undefined;
  render(<Editor preset="blocks" {...props} onReady={(e) => (editor = e)} />);
  await wait();
  if (!editor) throw new Error("no editor");
  return editor;
}
const leaving = (): boolean => {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

describe("docs/guide/media.md · in the page", () => {
  it("the browser asks before the page closes while an upload runs, and not after", async () => {
    let done: () => void = () => undefined;
    const uploader: Uploader = {
      sign: async () => ({ url: "https://s.test/put", publicUrl: "https://cdn.test/a.png" }),
      upload: () =>
        new Promise((resolve) => {
          done = () => resolve({ publicUrl: "https://cdn.test/a.png" });
        }),
    };
    const editor = await open({ uploader });
    expect(leaving()).toBe(false);
    const png = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      "a.png",
    );
    await act(async () => {
      await editor.uploads.insertFiles([png]);
    });
    await wait();
    expect(leaving()).toBe(true);
    await act(async () => done());
    await wait();
    expect(leaving()).toBe(false);
  });

  it("requireAlt: selecting a picture without alternative text asks for it", async () => {
    const editor = await open({
      features: { image: { requireAlt: true } },
      content: build.doc(
        { type: "image", attrs: { src: "https://cdn.test/a.png" } },
        build.p(build.text("after")),
      ),
    });
    await act(async () => {
      editor.focus();
      editor.tiptap.commands.setNodeSelection(0);
    });
    await wait(500);
    expect(
      screen.queryByRole("textbox", { name: /alternative|alt text|description/i }),
    ).not.toBeNull();
  });
});
