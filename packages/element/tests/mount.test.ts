import { build } from "@satrain/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type MountedEditor, type MountOptions, mountEditor } from "../src/mount.tsx";

const tick = (ms = 20): Promise<void> => new Promise((done) => setTimeout(done, ms));
const open: MountedEditor[] = [];
function mount(options?: MountOptions, target: HTMLElement = document.body): MountedEditor {
  const mounted = mountEditor(target, options);
  open.push(mounted);
  return mounted;
}
afterEach(async () => {
  for (const mounted of open.splice(0)) mounted.destroy();
  await tick();
  document.body.replaceChildren();
  document.documentElement.removeAttribute("lang");
});
const doc = (text: string) => build.doc(build.p(build.text(text)));

describe("mountEditor", () => {
  it("needs a node and nothing else", async () => {
    const mounted = mount();
    await vi.waitFor(() =>
      expect(document.body.querySelector(".satrain-prose[contenteditable=true]")).not.toBeNull(),
    );
    expect(mounted.editor.isMounted).toBe(true);
  });

  it("keeps what is already in the node", async () => {
    const own = document.createElement("p");
    own.textContent = "Own";
    document.body.append(own);
    mount();
    await tick();
    expect(own.isConnected).toBe(true);
  });

  it("speaks the language of the page around it unless told otherwise", () => {
    document.documentElement.lang = "ar-SA";
    expect(mount().editor.locale).toBe("ar");
    expect(mount({ locale: "en" }).editor.locale).toBe("en");
    document.documentElement.lang = "fr";
    expect(mount().editor.locale).toBe("en");
  });

  it("changes how it looks, its mode and its document without a new editor", async () => {
    const mounted = mount({ content: doc("One") });
    const { editor } = mounted;
    mounted.update({ theme: "dark", mode: "readOnly", content: doc("Two") });
    await vi.waitFor(() => expect(editor.getText()).toBe("Two"));
    expect(mounted.editor).toBe(editor);
    expect(editor.mode).toBe("readOnly");
    const theme = () =>
      document.body.querySelector(".satrain-root")?.getAttribute("data-satrain-theme");
    await vi.waitFor(() => expect(theme()).toBe("dark"));
    mounted.update({ theme: undefined });
    await vi.waitFor(() => expect(theme()).toBeNull());
  });

  it("an option read at creation makes a new editor with the same text and caret", async () => {
    const mounted = mount({ content: doc("Kept text") });
    await tick();
    const before = mounted.editor;
    before.selection.set(3, 5);
    mounted.update({ preset: "comment" });
    expect(mounted.editor).not.toBe(before);
    expect(mounted.editor.getText()).toBe("Kept text");
    expect(mounted.editor.selection.range()).toMatchObject({ from: 3, to: 5 });
    await vi.waitFor(() => expect(before.isDestroyed).toBe(true));
    expect(document.body.querySelectorAll(".satrain-prose[contenteditable=true]")).toHaveLength(1);
  });

  it("EC-LOC-05 the language changes in the same editor", async () => {
    const mounted = mount({ content: doc("Kept text") });
    await tick();
    const before = mounted.editor;
    mounted.update({ locale: "ar" });
    await vi.waitFor(() => expect(before.locale).toBe("ar"));
    expect(mounted.editor).toBe(before);
    mounted.update({ locale: undefined });
    await vi.waitFor(() => expect(before.locale).toBe("en"));
  });

  it("calls the newest function, so a framework may pass a new one on every render", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const mounted = mount({ onChange: first, change: { idleMs: 0 } });
    const { editor } = mounted;
    mounted.update({ onChange: second });
    expect(mounted.editor).toBe(editor);
    editor.commands.insertText("a");
    await vi.waitFor(() => expect(second).toHaveBeenCalledTimes(1));
    expect(first).not.toHaveBeenCalled();
  });

  it("the last words reach onChange when it is taken away, and nothing is left behind", async () => {
    const onChange = vi.fn();
    const mounted = mount({ onChange });
    await tick();
    mounted.editor.commands.insertText("last words");
    mounted.destroy();
    mounted.destroy();
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0].getText()).toBe("last words");
    await vi.waitFor(() => expect(mounted.editor.isDestroyed).toBe(true));
    expect(document.body.childElementCount).toBe(0);
  });

  it("puts your own nodes in the frame", async () => {
    const title = document.createElement("h2");
    title.textContent = "Title";
    mount({
      slots: {
        header: title,
        footer: (editor) => {
          const foot = document.createElement("small");
          foot.textContent = editor.locale;
          return foot;
        },
      },
    });
    await vi.waitFor(() => {
      expect(document.body.querySelector(".satrain-editor h2")).toBe(title);
      expect(document.body.querySelector(".satrain-editor small")?.textContent).toBe("en");
    });
  });
});
