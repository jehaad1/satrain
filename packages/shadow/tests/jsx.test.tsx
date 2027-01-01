import type { SatrainEditor } from "@satrain/core";
import { flushSync, useSignal } from "@shadow-js/core";
import { render } from "@shadow-js/web";
import { expect, it, vi } from "vitest";
import { Editor, useEditorState } from "../src/index.ts";

it("compiled JSX passes live getters and keeps the same editing surface", async () => {
  const [editor, receive] = useSignal<SatrainEditor | null>(null);
  const [locked, lock] = useSignal(false);
  function App() {
    const mode = useEditorState(editor, (e) => e.mode);
    return (
      <div>
        <Editor mode={locked() ? "readOnly" : "edit"} editor={receive} />
        <output>{mode()}</output>
      </div>
    );
  }
  const host = document.body.appendChild(document.createElement("div"));
  const dispose = render(() => <App />, host);
  await vi.dynamicImportSettled();
  await vi.waitFor(() => expect(host.querySelector("output")?.textContent).toBe("edit"));
  const before = editor();
  lock(true);
  flushSync();
  expect(host.querySelector("output")?.textContent).toBe("readOnly");
  expect(editor()).toBe(before);
  dispose();
  host.remove();
});
