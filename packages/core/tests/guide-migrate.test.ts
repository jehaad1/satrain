// @vitest-environment node
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { createContentEngine } from "../src/index.ts";

describe("docs/guide/migrate.md, a script in plain Node", () => {
  it("converts HTML rows with a jsdom document", () => {
    const { window } = new JSDOM("");
    const engine = createContentEngine({ preset: "blocks", document: window.document });
    const rows = [
      { id: "1", html: "<h1>Old</h1><ul><li>one</li></ul>" },
      { id: "2", html: "<p>text</p><script>alert(1)</script>" },
    ];
    const done = rows.map((row) => ({ id: row.id, ...engine.load(row.html, "html") }));
    expect(done[0]?.json["content"]).toMatchObject([{ type: "heading" }, { type: "bulletList" }]);
    expect(done[0]?.issues).toEqual([]);
    expect(JSON.stringify(done[1]?.json)).not.toContain("alert");
  });

  it("loads JSON, Markdown and text with no document at all", () => {
    expect(typeof globalThis.document).toBe("undefined");
    const engine = createContentEngine({ preset: "blocks" });
    const json = { type: "doc", content: [{ type: "paragraph" }] };
    for (const [input, type] of [
      [json, "json"],
      ["# Title", "markdown"],
      ["one\ntwo", "text"],
    ] as const) {
      const loaded = engine.load(input, type);
      expect(loaded.json["type"], type).toBe("doc");
      expect(loaded.issues, type).toEqual([]);
    }
  });
});
