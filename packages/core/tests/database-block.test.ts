// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  build,
  createContentEngine,
  createEditor,
  type JSONObject,
  type SatrainEditor,
} from "../src/index.ts";

const T = build.text;
const db = (attrs: Record<string, unknown> = {}): JSONObject =>
  build.node("database", { databaseId: "db_1", viewId: "v1", ...attrs } as never);
const engine = createContentEngine({ preset: "blocks", features: { database: true } });

const open: SatrainEditor[] = [];
function mk(blocks: JSONObject[]): SatrainEditor {
  const el = document.createElement("div");
  document.body.append(el);
  const e = createEditor({
    preset: "blocks",
    features: { database: true },
    content: build.doc(...blocks),
  });
  e.mount(el);
  open.push(e);
  return e;
}
afterEach(() => {
  for (const e of open.splice(0)) e.destroy();
  document.body.replaceChildren();
});

const attrsOf = (json: JSONObject): Record<string, unknown> =>
  ((json["content"] as JSONObject[])[0] as { attrs: Record<string, unknown> }).attrs;

describe("EC-DBX-14 · database block (reference node)", () => {
  it("is on in the blocks preset, off with features.database, and an extra anywhere else", () => {
    expect(createEditor({ preset: "blocks" }).features.has("database")).toBe(true);
    expect(
      createEditor({ preset: "blocks", features: { database: false } }).features.has("database"),
    ).toBe(false);
    expect(createEditor({ preset: "document" }).features.has("database")).toBe(false);
    expect(
      createEditor({ preset: "document", features: { database: true } }).features.has("database"),
    ).toBe(true);
  });

  it("lossless JSON / HTML round-trip keeps the reference; static HTML is script-free", () => {
    const json = engine.load(
      build.doc(db({ height: 400, showTitle: false }), build.p(T("after"))),
    ).json;
    expect(engine.canonical(engine.fromHTMLLossless(engine.toHTMLLossless(json)).json)).toEqual(
      engine.canonical(json),
    );
    const html = engine.toHTML(json);
    expect(html).toContain('class="satrain-database"');
    expect(html).toContain('data-database-id="db_1"');
    expect(html).not.toMatch(/<script|onerror|javascript:/i);
    expect(attrsOf(engine.load(html, "html").json)).toMatchObject({
      databaseId: "db_1",
      viewId: "v1",
      height: 400,
      showTitle: false,
    });
  });

  it("EC-SEC-01 hostile ids and sizes are sanitized", () => {
    const load = (a: Record<string, unknown>): Record<string, unknown> =>
      attrsOf(engine.load(build.doc(db(a))).json);
    expect(load({ databaseId: "<script>alert(1)</script>" })["databaseId"]).toBeNull();
    expect(load({ databaseId: "x".repeat(200) })["databaseId"]).toBeNull();
    expect(load({ viewId: "../../etc" })["viewId"]).toBeNull();
    expect(load({ height: 5 })["height"]).toBeNull();
    expect(load({ height: 99999 })["height"]).toBeNull();
    expect(load({ height: 300.4 })["height"]).toBe(300);
    expect(load({ showTitle: "yes" })["showTitle"]).toBeNull();
  });

  it("markdown exports a reference and reports the dropped view state", () => {
    const json = engine.load(build.doc(db())).json;
    expect(engine.toMarkdown(json).output).toContain("[Database](satrain:database/db_1)");
    expect(engine.report(json, "markdown").losses.some((l) => l.type === "database")).toBe(true);
  });

  it("the node view registers a host; two editors never share blocks; removal unregisters", async () => {
    const a = mk([db({ databaseId: "A" })]);
    const b = mk([db({ databaseId: "B" }), db({ databaseId: "C" })]);
    await Promise.resolve();
    expect(a.databases.list()).toHaveLength(1);
    expect(b.databases.list()).toHaveLength(2);
    expect(a.databases.list()[0]?.attrs().databaseId).toBe("A");
    expect(a.databases.list()[0]?.id).not.toBe("");
    expect(a.databases.provider).toBeNull();
  });

  it("setAttrs changes the active view without an undo step; remove deletes the block", async () => {
    const e = mk([db(), build.p(T("tail"))]);
    await Promise.resolve();
    const host = e.databases.list()[0];
    if (!host) throw new Error("no host");
    const before = e.activeState().canUndo;
    host.setAttrs({ viewId: "v2", height: 320 });
    expect(host.attrs()).toMatchObject({ viewId: "v2", height: 320 });
    expect(e.activeState().canUndo).toBe(before);
    host.remove();
    expect(JSON.stringify(e.getJSON())).not.toContain('"database"');
  });

  it("the host element isolates events and mutations (stopEvent / ignoreMutation)", async () => {
    const e = mk([db()]);
    await Promise.resolve();
    const host = e.databases.list()[0];
    const el = host?.element;
    if (!el) throw new Error("no host");
    const child = document.createElement("button");
    el.append(child);
    expect(el.parentElement?.classList.contains("satrain-database")).toBe(true);
    // Mutating the host does not change the document.
    const json = JSON.stringify(e.getJSON());
    child.textContent = "x";
    await Promise.resolve();
    expect(JSON.stringify(e.getJSON())).toBe(json);
  });

  const data = {
    schema: {
      name: "Tasks",
      fields: [
        { id: "name", name: "Name", type: "text" },
        {
          id: "tags",
          name: "Tags",
          type: "multiSelect",
          options: [{ id: "a", label: "Café", color: "blue" }],
        },
        { id: "due", name: "Due", type: "date" },
        { id: "late", name: "Late", type: "formula", expression: "1", resultType: "number" },
      ],
      views: [{ id: "v1", name: "Table", type: "table", visibleFields: ["name"] }],
    },
    rows: [
      {
        id: "r2",
        order: 2,
        values: { name: "Second <b>", due: { start: "2026-03-01", end: "2026-03-04" } },
      },
      { id: "r1", order: 1, values: { name: "First | one", tags: ["a", "gone"] } },
    ],
  };

  it("EC-DBX-51 a database without a host keeps its rows in the block: JSON, HTML and history carry them", async () => {
    const json = engine.load(build.doc(db({ data }))).json;
    expect(attrsOf(json)["data"]).toEqual(data);
    const html = engine.toHTML(json);
    expect(html).toContain("<td>Second &lt;b&gt;</td><td></td><td>2026-03-01 – 2026-03-04</td>");
    expect(attrsOf(engine.load(html, "html").json)["data"]).toEqual(data);
    const e = mk([db({ data })]);
    await Promise.resolve();
    const host = e.databases.list()[0];
    const rows = [...data.rows, { id: "r3", order: 3, values: { name: "Third" } }];
    host?.setAttrs({ data: { ...data, rows } });
    expect(e.activeState().canUndo).toBe(false);
    host?.remove();
    e.commands.undo();
    expect(JSON.stringify(attrsOf(e.getJSON())["data"])).toContain("Third");
  });

  it("EC-DBX-51 in Markdown the stored rows are a table, and the report says what a table cannot hold", () => {
    const json = engine.load(build.doc(db({ data }))).json;
    const { output, report } = engine.toMarkdown(json);
    expect(output).toMatch(/\| First \\\| one *\| Café, gone \|/);
    expect(JSON.stringify(report)).toContain("data");
  });

  it("EC-DBX-51 a stored database that cannot be read is dropped, the reference stays", () => {
    for (const broken of [
      {},
      { schema: { name: "x", fields: [], views: [] }, rows: [] },
      "x",
      { ...data, rows: [1] },
    ]) {
      const attrs = attrsOf(engine.load(build.doc(db({ data: broken }))).json);
      expect(attrs["data"] ?? null).toBeNull();
      expect(attrs["databaseId"]).toBe("db_1");
    }
  });
});
