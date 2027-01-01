import type {
  DatabaseContent,
  DatabaseHost,
  DatabaseRefAttrs,
  DatabaseRegistry,
} from "@satrain/core";
import { describe, expect, it } from "vitest";
import { documentDatabaseAdapter, storedDatabases } from "../src/index.ts";
import { makeIds, NOW } from "./fixtures.ts";

const tick = (): Promise<void> => new Promise((r) => setTimeout(r));

/** The blocks of a page, as the editor lists them. */
function registryOf(): DatabaseRegistry {
  let hosts: readonly DatabaseHost[] = [];
  const heard = new Set<() => void>();
  const say = (): void => {
    for (const cb of [...heard]) cb();
  };
  return {
    provider: null,
    list: () => hosts,
    get: (id) => hosts.find((h) => h.id === id) ?? null,
    subscribe: (cb) => {
      heard.add(cb);
      return () => heard.delete(cb);
    },
    register: (host) => {
      hosts = [...hosts, host];
      say();
      return () => {
        hosts = hosts.filter((h) => h !== host);
        say();
      };
    },
    touch: say,
  };
}

/** One page with database blocks, without an editor: a block is its attributes. */
function page() {
  const registry = registryOf();
  const block = (id: string, first: Partial<DatabaseRefAttrs>) => {
    let attrs: DatabaseRefAttrs = {
      id,
      databaseId: null,
      viewId: null,
      height: null,
      showTitle: null,
      ...first,
    };
    let writes = 0;
    const set = (patch: Partial<DatabaseRefAttrs>): void => {
      attrs = { ...attrs, ...patch };
      registry.touch();
    };
    const off = registry.register({
      id,
      element: null as never,
      attrs: () => attrs,
      setAttrs: (patch) => {
        writes++;
        set(patch);
      },
      select: () => undefined,
      focusParent: () => undefined,
      remove: () => undefined,
      editable: true,
      selected: false,
      onEnter: null,
    } satisfies DatabaseHost);
    return { attrs: () => attrs, set, off, writes: () => writes };
  };
  const adapter = documentDatabaseAdapter(registry, { clock: () => NOW, ids: makeIds() });
  const disconnect = adapter.connect();
  return { registry, block, adapter, disconnect };
}
const make = async (p: ReturnType<typeof page>, name = "Reading") => {
  const id = await p.adapter.createDatabase?.({ name, template: "blank" });
  if (!id) throw new Error("no database");
  return { id, block: p.block("b1", { databaseId: id }) };
};
const names = (data: DatabaseContent | null | undefined): unknown[] =>
  (data?.rows ?? []).map((r) => r.values["name"]).filter(Boolean);

describe("EC-DBX-51 · a database with no adapter lives in its block", () => {
  it("is written to the block as soon as the block exists, and after every change", async () => {
    const p = page();
    const { id, block } = await make(p);
    await tick();
    expect(block.attrs().data?.schema.name).toBe("Reading");
    const before = block.writes();
    void p.adapter.createRow(id, { name: "Dune" });
    void p.adapter.updateSchema(id, [{ op: "rename", name: "Books" }]);
    // Changes made together are one write.
    await tick();
    expect(block.writes()).toBe(before + 1);
    expect(block.attrs().data?.schema.name).toBe("Books");
    expect(names(block.attrs().data)).toEqual(["Dune"]);
  });

  it("opens from the block, follows a change made elsewhere, and does not write what it has just read", async () => {
    const one = page();
    const { id, block } = await make(one);
    await one.adapter.createRow(id, { name: "Dune" });
    await tick();
    const other = page();
    const copy = other.block("x1", { databaseId: id, data: block.attrs().data ?? null });
    expect(other.adapter.has(id)).toBe(true);
    await tick();
    expect(copy.writes()).toBe(0);
    await one.adapter.createRow(id, { name: "Emma" });
    await tick();
    copy.set({ data: block.attrs().data ?? null });
    const rows = other.adapter.rows(id, { limit: 10 } as never).getSnapshot();
    expect(rows !== "loading" && rows.rows.map((r) => r.values["name"])).toContain("Emma");
    await tick();
    expect(copy.writes()).toBe(0);
  });

  it("two blocks of one database both carry it; a second one without rows gets them", async () => {
    const p = page();
    const { id, block } = await make(p);
    const second = p.block("b2", { databaseId: id });
    await p.adapter.createRow(id, { name: "Dune" });
    await tick();
    expect(names(second.attrs().data)).toEqual(["Dune"]);
    expect(second.attrs().data).toBe(block.attrs().data);
  });

  it("comes back whole when the block is deleted and brought back by undo", async () => {
    const p = page();
    const { id, block } = await make(p);
    await p.adapter.createRow(id, { name: "Dune" });
    await tick();
    block.off();
    const back = p.block("b1", block.attrs());
    await p.adapter.createRow(id, { name: "Emma" });
    await tick();
    expect(names(back.attrs().data)).toEqual(["Dune", "Emma"]);
  });

  it("keeps fields and views that only a newer version knows", async () => {
    const p = page();
    const { id, block } = await make(p);
    await tick();
    const data = block.attrs().data as DatabaseContent; // as-ok: written above
    block.set({
      data: {
        ...data,
        schema: {
          ...data.schema,
          fields: [...data.schema.fields, { id: "voice", name: "Voice", type: "hologram" }],
          views: [...data.schema.views, { id: "globe", name: "Globe", type: "globe" }],
        },
      },
    });
    const schema = p.adapter.schema(id).getSnapshot();
    expect(typeof schema === "object" && schema.fields.map((f) => f.id)).not.toContain("voice");
    await p.adapter.createRow(id, { name: "Dune" });
    await tick();
    expect(block.attrs().data?.schema.fields.map((f) => f["id"])).toContain("voice");
    expect(block.attrs().data?.schema.views.map((v) => v["id"])).toContain("globe");
  });

  it("hands every database of a document over to a real store", async () => {
    const p = page();
    const { id, block } = await make(p);
    await p.adapter.createRow(id, { name: "Dune" });
    await tick();
    const doc = {
      type: "doc",
      content: [
        { type: "columns", content: [{ type: "database", attrs: block.attrs() }] },
        { type: "database", attrs: { databaseId: "theirs", data: null } },
      ],
    };
    const found = storedDatabases(doc);
    expect(found.map((d) => [d.databaseId, d.schema.name])).toEqual([[id, "Reading"]]);
    expect(found[0]?.rows.some((r) => r.values["name"] === "Dune")).toBe(true);
  });
});
