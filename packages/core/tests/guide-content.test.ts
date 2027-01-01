import { describe, expect, it, vi } from "vitest";
import {
  build,
  createContentEngine,
  createEditor,
  type Issue,
  type SatrainEditor,
} from "../src/index.ts";

const doc = build.doc(
  build.h(1, build.text("Plan")),
  build.p(build.text("Ship it "), build.text("today", build.mark("bold"))),
);
const open = (options: Parameters<typeof createEditor>[0] = {}): SatrainEditor =>
  createEditor({ preset: "blocks", content: doc, ...options });

describe("docs/guide/content.md", () => {
  it("unknown and unsafe parts are removed, and onLoadIssues says what changed", () => {
    const issues: Issue[] = [];
    const editor = open({
      content: build.doc(
        { type: "nothingLikeIt" },
        build.p(build.text("kept", build.mark("link", { href: "javascript:alert(1)" }))),
      ),
      onLoadIssues: (found) => issues.push(...found),
    });
    expect(JSON.stringify(editor.getJSON())).not.toContain("javascript:");
    expect(editor.getText()).toContain("kept");
    expect(issues.length).toBeGreaterThan(0);
  });

  it("onChange gives the text of the Markdown; setContent says nothing unless emit is set", async () => {
    vi.useFakeTimers();
    const seen: unknown[] = [];
    const editor = open({ onChange: (change) => seen.push(change.getMarkdown()) });
    editor.setContent(build.doc(build.p(build.text("silent"))));
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen).toEqual([]);
    editor.setContent(build.doc(build.p(build.text("loud"))), { emit: true });
    await vi.advanceTimersByTimeAsync(5000);
    expect(seen).toHaveLength(1);
    expect(String(seen[0]).trim()).toBe("loud");
    vi.useRealTimers();
  });

  it("setContent clears undo; keepHistory keeps it; Markdown can be given", () => {
    const editor = open();
    editor.setContent("# Title", { contentType: "markdown" });
    expect(editor.blocks.list()[0]?.type).toBe("heading");
    expect(editor.can().undo()).toBe(false);
    editor.setContent(doc, { keepHistory: true });
    editor.commands.undo();
    expect(editor.getText()).toContain("Title");
  });

  it("each call on blocks is one undo step", () => {
    const editor = open();
    const before = JSON.stringify(editor.getJSON());
    const [first, second] = editor.blocks.list();
    if (!first || !second) throw new Error("no blocks");
    const calls = [
      () => editor.blocks.update(first.id, { attrs: { textAlign: "center" } }),
      () => editor.blocks.insert({ type: "paragraph", text: "The end" }, { endOf: "doc" }),
      () => editor.blocks.move(second.id, { startOf: "doc" }),
      () => editor.blocks.duplicate(first.id),
      () => editor.blocks.remove(first.id),
      () => editor.blocks.turnInto(second.id, "heading", { level: 2 }),
    ];
    for (const [i, call] of calls.entries()) {
      call();
      expect(JSON.stringify(editor.getJSON()), `call ${i}`).not.toBe(before);
      editor.commands.undo();
      expect(JSON.stringify(editor.getJSON())).toBe(before);
    }
  });

  it("commands answer false in a read-only editor, and changes say where they came from", async () => {
    const locked = open({ mode: "readOnly" });
    expect(locked.commands.toggleBold()).toBe(false);
    expect(locked.commands.toggleHeading({ level: 2 })).toBe(false);
    vi.useFakeTimers();
    const editor = open();
    const sources: string[] = [];
    const stop = editor.on("change", (change) => sources.push(change.source));
    editor.blocks.insert({ type: "paragraph", text: "x" }, { endOf: "doc" });
    await vi.advanceTimersByTimeAsync(5000);
    expect(sources).toEqual(["api"]);
    stop();
    vi.useRealTimers();
  });

  it("the engine reads Markdown and writes HTML in plain Node", () => {
    expect(typeof document).toBe("undefined");
    const engine = createContentEngine({ preset: "blocks" });
    const { json } = engine.load("# Title\n\n**bold**", "markdown");
    expect(engine.toHTML(json)).toContain("<strong>bold</strong>");
    expect(open().getMarkdown().report).toBeDefined();
    expect(JSON.stringify(open().getJSON())).toContain("schemaVersion");
  });
});
