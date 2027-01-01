import { createEditor } from "@satrain/core";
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

describe("docs/guide/frameworks.md · without React", () => {
  it("the tags of the guide make an editor, and the HTML between them is the first document", async () => {
    const element = document.createElement("satrain-editor");
    element.setAttribute("name", "body");
    element.setAttribute("placeholder", "Write something");
    element.append(document.createElement("h2"), document.createElement("p"));
    element.firstElementChild?.append("Mine");
    element.lastElementChild?.append("First");
    document.body.append(document.createElement("form"));
    document.body.firstElementChild?.append(element);
    await vi.waitFor(() => expect(element.editor?.getText()).toContain("First"));
    expect(element.editor?.blocks.list().map((b) => b.type)).toEqual(["heading", "paragraph"]);
    expect(element.value).toContain("First");
    expect(element.getAttribute("name")).toBe("body");
  });

  it("the script of the guide: HTML from others goes into value, and is cleaned", async () => {
    const editor = document.body.appendChild(document.createElement("satrain-editor"));
    editor.format = "html";
    editor.value =
      '<p onclick="steal()">Safe<img src="x" onerror="steal()"></p><script>steal()</script>';
    await vi.waitFor(() => expect(editor.editor?.getText()).toContain("Safe"));
    expect(editor.value).not.toMatch(/steal|onerror|<script/);
    expect(document.body.querySelector("[onclick], [onerror], script")).toBeNull();
  });
});

describe("docs/guide/frameworks.md · only the engine", () => {
  it("the sample mounts an editor without menus or toolbars, and destroy takes it away", () => {
    const element = document.body.appendChild(document.createElement("div"));
    const editor = createEditor({ preset: "blocks" });
    editor.mount(element);
    expect(element.querySelector("[contenteditable=true]")).not.toBeNull();
    expect(document.body.querySelector("[role=toolbar], [role=menu]")).toBeNull();
    editor.destroy();
    expect(element.querySelector("[contenteditable]")).toBeNull();
  });
});
