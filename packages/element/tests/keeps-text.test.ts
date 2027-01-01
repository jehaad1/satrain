import { afterEach, describe, expect, it, vi } from "vitest";
import { mountEditor, type SatrainEditorElement } from "../src/index.ts";

// jsdom gives elements their internals without the parts of a form; a browser has them.
const internals = globalThis.ElementInternals?.prototype;
if (internals) {
  internals.setFormValue ??= () => undefined;
  internals.setValidity ??= () => undefined;
}
const tick = (ms = 20): Promise<void> => new Promise((done) => setTimeout(done, ms));
/** `<satrain-editor ...><p>One <strong>two</strong></p></satrain-editor>`, not in the page yet. */
function made(attributes: Record<string, string>, strong = "two"): SatrainEditorElement {
  const el = document.createElement("satrain-editor");
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  const [p, b] = [document.createElement("p"), document.createElement("strong")];
  b.textContent = strong;
  p.append("One ", b);
  el.append(p);
  return el;
}
const quiet = () => vi.spyOn(console, "error").mockImplementation(() => undefined);
afterEach(async () => {
  document.body.replaceChildren();
  await tick();
  vi.restoreAllMocks();
});

describe("EC-ELM-01 an option that does not exist never costs the text", () => {
  it("the text stays in the page and in the form, and the page is told", async () => {
    quiet();
    const told: string[] = [];
    const el = made({ name: "body", format: "html", preset: "Blocks" });
    el.addEventListener("satrain-error", (e) =>
      told.push((e as CustomEvent<Error>).detail.message),
    );
    const form = document.createElement("form");
    form.append(el);
    document.body.append(form);
    await tick();
    expect(told).toHaveLength(1);
    expect(told[0]).toContain("Blocks");
    expect(el.innerHTML).toBe("<p>One <strong>two</strong></p>");
    expect(el.value).toBe("<p>One <strong>two</strong></p>");
    expect(el.editor).toBeNull();
    // Put right, it starts, with the same text.
    el.setAttribute("preset", "blocks");
    await vi.waitFor(() => expect(el.editor?.getText()).toBe("One two"));
    expect(el.value).toContain("<strong>two</strong>");
  });

  it("changed to one while it is open, the editor goes on as it was", async () => {
    quiet();
    const el = made({ format: "text" });
    document.body.append(el);
    await tick();
    const before = el.editor;
    el.setAttribute("preset", "nonsense");
    await tick();
    expect(el.editor).toBe(before);
    expect(el.value).toBe("One two");
  });

  it("mountEditor throws and keeps the options it had", async () => {
    const mounted = mountEditor(document.body, { content: "Two", contentType: "text" });
    // @ts-expect-error no such preset
    expect(() => mounted.update({ preset: "nonsense" })).toThrow("nonsense");
    mounted.update({ placeholder: "Write" });
    expect(mounted.editor.getText()).toBe("Two");
    mounted.destroy();
  });
});

describe("EC-ELM-02 off the page, value is what it was", () => {
  it.each(["text", "html", "markdown", "json"] as const)("%s", async (format) => {
    const el = made({ format });
    document.body.append(el);
    await tick();
    const before = el.value;
    expect(before).toContain("two");
    el.remove();
    await tick();
    expect(el.editor).toBeNull();
    expect(el.value).toBe(before);
    expect(el.json?.["type"]).toBe("doc");
    document.body.append(el);
    await tick();
    expect(el.value).toBe(before);
    expect(el.editor?.getText()).toBe("One two");
  });
});
