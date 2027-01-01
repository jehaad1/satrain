// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/paste/pipeline.ts", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

Reflect.set(globalThis, "satrainColdChunks", true);
globalThis.ClipboardEvent ??= class extends Event {} as never; // jsdom has none; ProseMirror makes one

const { build, createEditor } = await import("../src/index.ts");
type Editor = ReturnType<typeof createEditor>;

let editor: Editor;
let notices: string[];
const paste = (files: readonly File[], data: Record<string, string>): void => {
  const event = new Event("paste", { bubbles: true, cancelable: true });
  Object.defineProperty(event, "clipboardData", {
    value: {
      files,
      items: files.map((f) => ({ kind: "file", type: f.type, getAsFile: () => f })),
      types: [...Object.keys(data), ...(files.length > 0 ? ["Files"] : [])],
      getData: (type: string) => data[type] ?? "",
    },
  });
  editor.tiptap.view.dom.dispatchEvent(event);
};

beforeEach(() => {
  const host = document.createElement("div");
  document.body.append(host);
  notices = [];
  editor = createEditor({
    preset: "blocks",
    content: build.doc(build.p(build.text("seed "))),
    uploader: {
      prepare: () => new Promise(() => undefined),
      transport: () => new Promise(() => undefined),
    } as never,
  });
  editor.on("notice", (n) => notices.push(n.code));
  editor.mount(host);
  editor.focus("end");
});
afterEach(() => editor.destroy());

describe("EC-PST-23 · the paste chunk cannot be fetched", () => {
  it("only HTML: the words arrive, block by block, no script text, and the person is told", async () => {
    paste([], {
      "text/html":
        "<style>p{}</style><h2>Plan</h2><ul><li>one <b>two</b></li><li>three</li></ul><script>alert(1)</script><p>a<br>b</p>",
    });
    await vi.waitFor(() => expect(notices).toContain("paste.plain"));
    expect(editor.getText()).toMatch(/seed Plan\n+one two\n+three\n+a\n+b/);
    expect(editor.getText()).not.toMatch(/alert|p\{/);
  });

  it("a file goes to the uploads", async () => {
    paste([new File([new Uint8Array([1, 2, 3])], "notes.pdf", { type: "application/pdf" })], {});
    await vi.waitFor(() => expect(editor.uploads.list()).toHaveLength(1));
  });

  it("nothing readable: the person is told, and code can wait for the result", async () => {
    const outcome = editor.clipboard.paste({ html: "<img src='https://example.com/a.png'>" });
    expect(outcome.handledBy).toBe("deferred");
    expect(await outcome.done).toMatchObject({ handled: false, handledBy: "none" });
    expect(notices).toContain("paste.failed");
    const text = editor.clipboard.paste({ text: "words" });
    expect(await text.done).toMatchObject({ handled: true, handledBy: "text" });
  });
});
