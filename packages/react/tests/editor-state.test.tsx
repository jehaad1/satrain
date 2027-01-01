import { build, type SatrainEditor } from "@satrain/core";
import { act, render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Editor, useEditor, useEditorState } from "../src/index.ts";

let runs = 0;
let editor: SatrainEditor | undefined;

function Probe(): React.JSX.Element {
  const [name, setName] = useState("first");
  const value = useEditorState(useEditor(), (e) => {
    runs += 1;
    return { name, blocks: e.blocks.list().length };
  });
  return (
    <button type="button" onClick={() => setName("second")}>
      {`${value.name} ${value.blocks}`}
    </button>
  );
}

describe("EC-OVL-22 · useEditorState follows what its selector closes over", () => {
  it("answers anew when the component's own state changes and the document does not", async () => {
    render(
      <Editor content={build.doc(build.p("one"))} onReady={(e) => (editor = e)}>
        <Probe />
      </Editor>,
    );
    const button = await screen.findByRole("button", { name: /^first/ });
    const before = editor?.revision;
    act(() => button.click());
    expect(button.textContent).toMatch(/^second/);
    expect(editor?.revision).toBe(before);
  });

  it("asks a selector once for a revision, however often React reads the snapshot", async () => {
    render(
      <Editor content={build.doc(build.p("one"))} onReady={(e) => (editor = e)}>
        <Probe />
      </Editor>,
    );
    await screen.findByRole("button", { name: /^first/ });
    runs = 0;
    act(() => {
      editor?.setContent(build.doc(build.p("one"), build.p("two")));
    });
    expect(screen.getByRole("button", { name: /^first/ }).textContent).toBe("first 2");
    expect(runs).toBeLessThanOrEqual(2); // the notice, then the render with its new selector
  });
});
