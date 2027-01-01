import { createContentEngine } from "@satrain/core";
import { Content } from "@satrain/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { templateData } from "../src/index.ts";
import { renderDatabaseHtml } from "../src/static.tsx";
import { makeIds, NOW } from "./fixtures.ts";

const data = templateData("tasks", { now: NOW, ids: makeIds() });
const rows = data.rows.map((r) => ({ ...r, createdAt: NOW, updatedAt: NOW }));
const engine = createContentEngine({ preset: "blocks", features: { database: true } });
const doc = {
  type: "doc",
  content: [
    { type: "database", attrs: { databaseId: "tasks", viewId: "table" } },
    { type: "paragraph", content: [{ type: "text", text: "after" }] },
  ],
};

describe("EC-DBX-26 · static database rendering (SSR, no client JS)", () => {
  it("renders table, board, chart, calendar from a snapshot; escapes everything", () => {
    const evil = [
      { ...rows[0], values: { ...rows[0]?.values, name: "<img src=x onerror=alert(1)>" } },
      ...rows.slice(1),
    ] as typeof rows;
    for (const view of data.schema.views) {
      const html = renderDatabaseHtml({
        schema: data.schema,
        rows: evil,
        viewId: view.id,
        now: NOW,
      });
      expect(html).not.toMatch(/<img/i); // escaped: the text stays visible but is never markup
      expect(html.length).toBeGreaterThan(50);
    }
    const table = renderDatabaseHtml({ schema: data.schema, rows, viewId: "table", now: NOW });
    expect(table).toContain("<table");
    expect(table).toContain("Write the spec");
    expect(table).toContain('data-color="green"');
    expect(renderDatabaseHtml({ schema: data.schema, rows, viewId: "board", now: NOW })).toContain(
      "satrain-db-column",
    );
    expect(renderDatabaseHtml({ schema: data.schema, rows, viewId: "chart", now: NOW })).toContain(
      "<svg",
    );
    expect(renderDatabaseHtml({ schema: data.schema, rows, viewId: "calendar", now: NOW })).toMatch(
      /Mar \d+, 2026/,
    );
  });
  it("EC-DBX-112 names what has no value in words of the page's language, never with a dash or an arrow", () => {
    const fields = [
      ...data.schema.fields,
      { id: "ok", name: "Checked", type: "checkbox" as const },
      { id: "team", name: "Team", type: "select" as const, options: [{ id: "a", label: "Alpha" }] },
    ];
    const some = rows.map((r, i) => ({
      ...r,
      values: { ...r.values, ok: i === 0, ...(i === 0 ? { team: "a" } : {}) },
    }));
    const page = (locale: string, view: object): string =>
      renderDatabaseHtml({
        schema: {
          ...data.schema,
          fields,
          views: [{ id: "v", name: "V", visibleFields: [], ...view } as never],
        },
        rows: some,
        locale,
        now: NOW,
      });
    const chart = { type: "chart", config: { kind: "stacked", x: "ok", series: "team" } };
    const seen = {
      en: [
        page("en", { type: "board", group: { field: "team" } }),
        page("en", { type: "board", group: { field: "ok" } }),
        page("en", chart),
      ],
      ar: [
        page("ar-SA", { type: "board", group: { field: "team" } }),
        page("ar-SA", { type: "board", group: { field: "ok" } }),
        page("ar-SA", chart),
      ],
    };
    expect(seen.en[0]).toContain("No Team");
    expect(seen.en[1]).toContain("Not Checked");
    expect(seen.en[2]).toContain("No Team");
    expect(seen.en[2]).toContain("Not Checked");
    expect(seen.ar[0]).toContain("بلا Team");
    expect(seen.ar[1]).toContain("بدون Checked");
    expect(seen.ar[2]).toContain("بلا Team");
    const all = [...seen.en, ...seen.ar, page("ar", { type: "calendar" })].join("");
    expect(all).not.toMatch(/[—→]/);
  });
  it("<Content databases> fills the block; unknown ids and hostile placeholders are left alone", () => {
    const html = renderDatabaseHtml({ schema: data.schema, rows, viewId: "table", now: NOW });
    const out = renderToStaticMarkup(
      <Content content={doc as never} engine={engine} databases={{ tasks: html }} />,
    );
    expect(out).toContain("satrain-db--static");
    expect(out).toContain("Write the spec");
    expect(out).toContain("after");
    const none = renderToStaticMarkup(
      <Content content={doc as never} engine={engine} databases={{ other: html }} />,
    );
    expect(none).not.toContain("satrain-db--static");
    const proto = renderToStaticMarkup(
      <Content content={doc as never} engine={engine} databases={{}} />,
    );
    expect(proto).toContain('data-database-id="tasks"');
  });
  it("honors the row limit and says so", () => {
    const html = renderDatabaseHtml({
      schema: data.schema,
      rows,
      viewId: "table",
      now: NOW,
      limit: 2,
    });
    expect(html.match(/<tr>/g)?.length).toBe(3); // header + 2 rows
    expect(html).toContain("2 / 6");
  });
});

describe("EC-DBX-30 · relations in a static render", () => {
  it("shows linked titles and rollups when the related databases are given, and a neutral label without", () => {
    const view = {
      id: "t",
      name: "T",
      type: "table" as const,
      visibleFields: ["name", "tasks", "hours"],
    };
    const projects = {
      name: "Projects",
      fields: [
        { id: "name", name: "Name", type: "text" as const },
        { id: "tasks", name: "Tasks", type: "relation" as const, target: "tasks" },
        {
          id: "hours",
          name: "Hours",
          type: "rollup" as const,
          relation: "tasks",
          field: "estimate",
          fn: "sum" as const,
        },
      ],
      views: [view],
    };
    const first = rows[0];
    const second = rows[1];
    if (!first || !second) throw new Error("fixture rows missing");
    const project = {
      id: "p1",
      order: 1,
      createdAt: NOW,
      updatedAt: NOW,
      values: { name: "Apollo", tasks: [first.id, second.id] },
    };
    const withData = renderDatabaseHtml({
      schema: projects,
      rows: [project],
      now: NOW,
      related: { tasks: { schema: data.schema, rows } },
    });
    expect(withData).toContain("Write the spec");
    expect(withData).toContain("Design the home screen");
    expect(withData).toContain(">9<"); // 3 + 6 hours
    expect(withData).not.toContain(first.id);
    const without = renderDatabaseHtml({ schema: projects, rows: [project], now: NOW });
    expect(without).not.toContain("Write the spec");
    expect(without).not.toContain(first.id);
  });
});
