// @vitest-environment node
import { build, createContentEngine, defineFeature, type JSONObject } from "@satrain/core";
import { mergeAttributes, Node } from "@tiptap/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { templateData } from "../../database/src/index.ts";
import { renderDatabaseHtml } from "../../database/src/static.tsx";
import { Content } from "../src/ssr.ts";

const doc = build.doc(build.h(1, build.text("Title")), build.p(build.text("Body 123")));
let made = 0;
const data = templateData("tasks", { now: 1_700_000_000_000, ids: () => `i${++made}` });
const rows = data.rows.map((r) => ({ ...r, createdAt: 1, updatedAt: 1 }));
const card = defineFeature({
  id: "recipeCard",
  group: "structure",
  nodes: ["recipeCard"],
  extensions: () => [
    Node.create({
      name: "recipeCard",
      group: "block",
      atom: true,
      addAttributes: () => ({ title: { default: "" } }),
      parseHTML: () => [{ tag: "div[data-recipe]" }],
      renderHTML: ({ HTMLAttributes }) => [
        "div",
        mergeAttributes(HTMLAttributes, { "data-recipe": "" }),
        String(HTMLAttributes["title"]),
      ],
    }),
  ],
});

describe("docs/guide/ssr.md", () => {
  it("Content takes className, theme, dir, lang and numerals", () => {
    const html = renderToStaticMarkup(
      <Content content={doc} className="mine" theme="dark" dir="rtl" lang="ar" numerals="arab" />,
    );
    expect(html).toContain("mine");
    expect(html).toContain('data-satrain-theme="dark"');
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('lang="ar"');
    expect(html).toContain('data-satrain-numerals="arab"');
    expect(html).toContain("Title");
  });

  it("the content engine gives HTML and text for a feed or an index", () => {
    const engine = createContentEngine({ preset: "blocks" });
    expect(engine.toHTML(engine.load(doc).json)).toContain("<h1");
    expect(engine.toText(doc)).toContain("Body 123");
  });

  it("a click-to-load engine gives static readers a link without a player", () => {
    const engine = createContentEngine({
      preset: "blocks",
      features: { embed: { clickToLoad: true } },
    });
    const url = "https://vimeo.com/123456789";
    const content = build.doc({ type: "embed", attrs: { url } });
    const html = renderToStaticMarkup(<Content content={content} engine={engine} />);
    expect(html).toContain(`href="${url}"`);
    expect(html).not.toMatch(/<(iframe|button|img)\b/);
  });

  it("an engine that knows your block draws it", () => {
    const engine = createContentEngine({ preset: "blocks", extend: [card] });
    const own: JSONObject = build.doc({ type: "recipeCard", attrs: { title: "Kabsa" } });
    expect(renderToStaticMarkup(<Content content={own} engine={engine} />)).toContain("Kabsa");
  });

  it("a database in the document is a table; one in your store is the HTML you pass in", () => {
    const kept = build.doc({
      type: "database",
      attrs: { databaseId: "d1", data: { schema: data.schema, rows } },
    });
    const drawn = renderToStaticMarkup(<Content content={kept as JSONObject} />);
    expect(drawn).toContain("<table");
    expect(drawn).toContain("Write the spec");

    const engine = createContentEngine({ preset: "blocks" });
    const table = renderDatabaseHtml({ schema: data.schema, rows });
    const reference = build.doc({ type: "database", attrs: { databaseId: "d2" } });
    const html = renderToStaticMarkup(
      <Content content={reference} engine={engine} databases={{ d2: table }} />,
    );
    expect(html).toContain("<table");
    expect(html).toContain("Write the spec");
  });
});
