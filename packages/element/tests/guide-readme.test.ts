import { afterEach, describe, expect, it, vi } from "vitest";
import "../src/index.ts";

// jsdom gives elements their internals without the parts of a form; a browser has them.
const internals = globalThis.ElementInternals?.prototype;
if (internals) {
  internals.setFormValue ??= () => undefined;
  internals.setValidity ??= () => undefined;
}
const tick = (ms = 30): Promise<void> => new Promise((done) => setTimeout(done, ms));
afterEach(async () => {
  document.body.replaceChildren();
  await tick();
});
async function add(attributes: Record<string, string>) {
  const element = document.createElement("satrain-editor");
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  const ready: unknown[] = [];
  element.addEventListener("satrain-ready", (e) => ready.push((e as CustomEvent).detail));
  document.body.append(element);
  await vi.waitFor(() => expect(element.editor).not.toBeNull());
  await tick();
  const editor = element.editor;
  if (!editor) throw new Error("no editor");
  return { element, editor, ready };
}

describe("packages/element/README.md", () => {
  it("satrain-ready has the editor, format decides what value holds, aria-label names it", async () => {
    const { element, editor, ready } = await add({
      format: "markdown",
      value: "# Title",
      "aria-label": "Note",
    });
    await vi.waitFor(() => expect(ready).toHaveLength(1));
    expect(ready[0]).toBe(editor);
    expect(editor.blocks.list()[0]?.type).toBe("heading");
    expect(element.value.trim()).toBe("# Title");
    expect(element.json?.["type"]).toBe("doc");
    expect(element.querySelector('[aria-label="Note"][contenteditable]')).not.toBeNull();
  });

  it("input comes after the person pauses; change comes when the focus leaves after a change", async () => {
    const { element, editor } = await add({ autofocus: "" });
    const heard: string[] = [];
    element.addEventListener("input", (e) => e.target === element && heard.push("input"));
    element.addEventListener("change", (e) => e.target === element && heard.push("change"));
    const away = document.body.appendChild(document.createElement("button"));
    editor.focus("end");
    await tick();
    editor.commands.insertText("hello");
    await vi.waitFor(() => expect(heard).toContain("input"), { timeout: 3000 });
    away.focus();
    await vi.waitFor(() => expect(heard).toContain("change"), { timeout: 3000 });
  });

  it("readonly and disabled stop editing, and can be taken back", async () => {
    const { element, editor } = await add({ readonly: "" });
    expect(editor.isEditable).toBe(false);
    element.readOnly = false;
    await vi.waitFor(() => expect(element.editor?.isEditable).toBe(true));
    element.disabled = true;
    await vi.waitFor(() => expect(element.editor?.isEditable).toBe(false));
  });

  it("a value that cannot be read raises satrain-error and leaves the document", async () => {
    const { element } = await add({ format: "text", value: "stays" });
    const errors: unknown[] = [];
    element.addEventListener("satrain-error", (e) => errors.push((e as CustomEvent).detail));
    element.format = "json";
    element.value = "{ not json";
    await vi.waitFor(() => expect(errors).toHaveLength(1));
    expect(element.editor?.getText()).toBe("stays");
  });
});
