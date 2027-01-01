import type { SatrainEditor } from "@satrain/core";
import { flushSync, useEffect, useSignal } from "@shadow-js/core";
import { render } from "@shadow-js/web";
import { expect, it, vi } from "vitest";
import { HeadlessEditor, useEditorState } from "../src/headless.ts";

// as-ok: keep literal preset names for the table
it.each(["inline", "mini", "comment", "chat"] as const)(
  "types and undoes in %s with no toolbar",
  (preset) => {
    const [editor, receive] = useSignal<SatrainEditor | null>(null);
    const [mode, change] = useSignal<"edit" | "readOnly">("edit");
    const host = document.body.appendChild(document.createElement("div"));
    const dispose = render(
      () => HeadlessEditor({ preset, locale: "ar", mode, editor: receive }),
      host,
    );
    flushSync();
    const live = editor();
    if (!live) throw new Error("Missing editor");
    expect(host.querySelector("[contenteditable=true]")?.getAttribute("dir")).toBe("rtl");
    expect(host.querySelector("[role=toolbar]")).toBeNull();
    expect(live.commands.insertText("كتابة")).toBe(true);
    expect(live.getText()).toBe("كتابة");
    expect(live.commands.undo()).toBe(true);
    expect(live.getText()).toBe("");
    change("readOnly");
    flushSync();
    expect(editor()).toBe(live);
    expect(live.mode).toBe("readOnly");
    dispose();
    expect(live.isDestroyed).toBe(true);
    expect(editor()).toBeNull();
    host.remove();
  },
);

it("evaluates on demand, skips unchanged selections and drops idle readers", () => {
  const [editor, receive] = useSignal<SatrainEditor | null>(null);
  const [watch, setWatch] = useSignal(true);
  const select = vi.fn((e: SatrainEditor) => e.mode);
  const unused = vi.fn((e: SatrainEditor) => e.stats().words);
  const seen = vi.fn();
  const host = document.body.appendChild(document.createElement("div"));
  const dispose = render(() => {
    useEditorState(editor, unused);
    const value = useEditorState(editor, select);
    useEffect(() => {
      if (watch()) seen(value());
    });
    return HeadlessEditor({ preset: "mini", editor: receive });
  }, host);
  flushSync();
  const live = editor();
  if (!live) throw new Error("Missing editor");
  expect(seen).toHaveBeenLastCalledWith("edit");
  const first = seen.mock.calls.length;
  live.commands.insertText("a");
  flushSync();
  expect(seen).toHaveBeenCalledTimes(first);
  live.setMode("readOnly");
  flushSync();
  expect(seen).toHaveBeenCalledTimes(first + 1);
  expect(seen).toHaveBeenLastCalledWith("readOnly");
  setWatch(false);
  flushSync();
  const reads = select.mock.calls.length;
  live.setMode("edit");
  flushSync();
  live.commands.insertText("b");
  flushSync();
  expect(select).toHaveBeenCalledTimes(reads);
  expect(unused).not.toHaveBeenCalled();
  setWatch(true);
  flushSync();
  expect(seen).toHaveBeenLastCalledWith("edit");
  dispose();
  host.remove();
});

it("tracks a mode change from the editor callback and switches selected editors", () => {
  const [editor, receive] = useSignal<SatrainEditor | null>(null);
  const [mode, lock] = useSignal<"edit" | "readOnly">("edit");
  const host = document.body.appendChild(document.createElement("div"));
  const selected = vi.fn();
  const dispose = render(() => {
    const state = useEditorState(editor, (e) => e.mode);
    useEffect(() => {
      selected(state());
    });
    return HeadlessEditor({
      mode,
      editor: (live) => {
        receive(live);
        if (live) lock("readOnly");
      },
    });
  }, host);
  flushSync();
  expect(editor()?.mode).toBe("readOnly");
  expect(selected).toHaveBeenLastCalledWith("readOnly");
  receive(null);
  flushSync();
  expect(selected).toHaveBeenLastCalledWith(undefined);
  dispose();
  host.remove();
});
