import { build, createEditor, type JSONObject } from "@satrain/core";
import { describe, expect, it } from "vitest";
import { blockKind } from "../src/ui/block-kind.ts";

const { p: para, text, h, ul } = build;
const p = (words: string): JSONObject => para(text(words));
const box = (type: string, ...content: JSONObject[]): JSONObject => ({ type, content });
const table = box("table", box("tableRow", box("tableCell", p("one")), box("tableCell", p("two"))));

/** The kind that is named when everything of this document is selected. */
function kindOf(...content: JSONObject[]): string | null {
  const e = createEditor({ preset: "blocks", content: build.doc(...content) });
  const host = document.body.appendChild(document.createElement("div"));
  e.mount(host);
  e.tiptap.commands.setTextSelection({ from: 0, to: e.tiptap.state.doc.content.size });
  const kind = blockKind(e);
  e.destroy();
  host.remove();
  return kind;
}

describe("EC-SEL-53 the bar over selected words names their kind", () => {
  it("one kind is named, over many lines and in a box", () => {
    expect(kindOf(h(1, text("a")))).toBe("heading1");
    expect(kindOf(p("a"), p("b"))).toBe("paragraph");
    expect(kindOf(ul([p("a")], [p("b"), ul([p("c")])]))).toBe("bulletList");
    expect(kindOf(box("blockquote", p("a"), p("b")))).toBe("blockquote");
    expect(kindOf(table)).toBe("paragraph");
  });
  it("different kinds have no name", () => {
    expect(kindOf(h(1, text("a")), p("b"))).toBeNull();
    expect(kindOf(h(1, text("a")), h(2, text("b")))).toBeNull();
    expect(kindOf(p("a"), ul([p("b")]))).toBeNull();
    expect(kindOf(ul([p("a")]), box("codeBlock", text("b")))).toBeNull();
    expect(kindOf(box("callout", h(2, text("a")), p("b")))).toBeNull();
  });
});
