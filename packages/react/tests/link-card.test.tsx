import type { SatrainEditor } from "@satrain/core";
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "../src/index.ts";

afterEach(cleanup);

const card = (): HTMLElement | null => document.body.querySelector(".satrain-link-card");
const link = {
  type: "text",
  text: "the guide",
  marks: [{ type: "link", attrs: { href: "https://example.com/guide", title: null } }],
};

describe("EC-LNK-05 · the first click on a link", () => {
  it("counts when the code of the card is not here yet", async () => {
    let editor: SatrainEditor | undefined;
    render(
      <Editor
        content={{ type: "doc", content: [{ type: "paragraph", content: [link] }] }}
        onReady={(e) => {
          editor = e;
        }}
      />,
    );
    const words = document.body.querySelector(".satrain-prose a[href]");
    if (!words) throw new Error("no link");
    fireEvent.pointerDown(words);
    act(() => editor?.selection.set(4));
    fireEvent.click(words, { detail: 1 });
    expect(card()).toBeNull();
    await waitFor(() => expect(card()?.textContent ?? "").toContain("example.com/guide"), {
      timeout: 4000,
    });
  });
});
