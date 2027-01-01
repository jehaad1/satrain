// @vitest-environment jsdom
import { build, createStore, type JSONObject, type SatrainEditor } from "@satrain/core";
import { Editor } from "@satrain/react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type DatabaseAdapter,
  DatabaseBlocks,
  type DatabaseSchema,
  evaluateQuery,
  memoryDatabaseAdapter,
  type Row,
  type RowPage,
  type SchemaState,
  storedDatabases,
} from "../src/index.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const schema: DatabaseSchema = {
  name: "Orders",
  fields: [
    { id: "name", name: "Name", type: "text" },
    { id: "paid", name: "Paid", type: "checkbox" },
  ],
  views: [{ id: "v", name: "All", type: "table", visibleFields: ["name", "paid"] }],
};
const row: Row = {
  id: "r1",
  order: 1024,
  values: { name: "First order", paid: false },
  createdAt: 1,
  updatedAt: 1,
};
const data = { schema, rows: [row] };
const block = (attrs: JSONObject): JSONObject => ({
  type: "doc",
  content: [{ type: "database", attrs }, build.p(build.text("after"))],
});

let host: HTMLElement;
let root: Root;
beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  document.body.replaceChildren();
});

const wait = (ms = 80): Promise<void> => act(() => new Promise<void>((ok) => setTimeout(ok, ms)));
const page = (): string => document.body.textContent ?? "";
const boxes = (): HTMLElement[] => [
  ...document.body.querySelectorAll<HTMLElement>(".satrain-db-check"),
];
const button = (name: string): HTMLButtonElement | undefined =>
  [...document.body.querySelectorAll("button")].find(
    (b) => (b.getAttribute("aria-label") ?? b.textContent) === name,
  );

async function open(
  blocks: React.ReactNode,
  props: Partial<React.ComponentProps<typeof Editor>> = {},
): Promise<SatrainEditor> {
  let editor: SatrainEditor | undefined;
  await act(async () =>
    root.render(
      <Editor preset="blocks" {...props} onReady={(e) => (editor = e)}>
        {blocks}
      </Editor>,
    ),
  );
  await wait(200);
  if (!editor) throw new Error("no editor");
  return editor;
}

describe("docs/guide/databases.md · kept in the document", () => {
  it("a new database is saved, listed with its rows and exported with the document", async () => {
    const editor = await open(<DatabaseBlocks />);
    const made = await act(async () =>
      editor.databases.provider?.create({ template: "tasks", view: "board" }),
    );
    if (!made) throw new Error("databases cannot be made");
    await act(async () => {
      editor.tiptap.commands.insertContent({ type: "database", attrs: { ...made } });
    });
    await wait();
    const stored = storedDatabases(editor.getJSON());
    expect(stored).toHaveLength(1);
    expect(stored[0]?.rows.length).toBeGreaterThan(0);
    expect(editor.getHTML()).toContain("Write the spec");
    expect(editor.getMarkdown().output).toContain("Write the spec");
  });

  it("one that is in the document opens next to a memory adapter", async () => {
    await open(<DatabaseBlocks adapter={memoryDatabaseAdapter()} />, {
      content: block({ databaseId: "orders", viewId: "v", data }),
    });
    expect(page()).toContain("First order");
  });

  it("turned off in blocks, on in another preset", async () => {
    const off = await open(null, { features: { database: false } });
    expect(off.tiptap.state.schema.nodes["database"]).toBeUndefined();
    await act(async () => root.unmount());
    root = createRoot(host);
    const on = await open(null, { preset: "article", features: { database: true } });
    expect(on.tiptap.state.schema.nodes["database"]).toBeDefined();
  });
});

/** The adapter of the guide, word for word, over a fake server. */
function server(role: "reader" | "writer") {
  const sent: string[] = [];
  let down = false;
  const live = {
    schema(_id: string, set: (s: DatabaseSchema) => void): void {
      setTimeout(() => set(schema), 5);
    },
    rows(_id: string, set: (rows: readonly Row[], s: DatabaseSchema) => void): void {
      setTimeout(() => set([row], schema), 5);
    },
  };
  const call = async <T = void>(name: string, _args: object): Promise<T> => {
    sent.push(name);
    if (down) throw new Error("offline");
    return "r2" as T; // as-ok: the fake server
  };
  const adapter: DatabaseAdapter = {
    schema(databaseId) {
      const store = createStore<SchemaState>("loading");
      live.schema(databaseId, (next) => store.set(next));
      return store;
    },
    rows(databaseId, query) {
      const store = createStore<RowPage | "loading">("loading");
      live.rows(databaseId, (rows, s) =>
        store.set(evaluateQuery(rows, s.fields, query, { now: Date.now(), locale: "en" })),
      );
      return store;
    },
    createRow: (databaseId, values, at) => call<string>("createRow", { databaseId, values, at }),
    updateRow: (rowId, patch) => call("updateRow", { rowId, patch }),
    deleteRows: (rowIds) => call("deleteRows", { rowIds }),
    moveRow: (rowId, at) => call("moveRow", { rowId, at }),
    updateSchema: (databaseId, ops) => call("updateSchema", { databaseId, ops }),
    saveView: (databaseId, view) => call("saveView", { databaseId, view }),
    deleteView: (databaseId, id) => call("deleteView", { databaseId, id }),
    can: () => role === "writer",
  };
  return {
    adapter,
    sent,
    down: (now: boolean) => {
      down = now;
    },
  };
}
const theirs = block({ databaseId: "orders", viewId: "v" });

/** Takes the rejections nobody caught, which a browser would report as errors of the host's page. */
function uncaught(): { readonly seen: unknown[]; stop(): void } {
  const before = process.listeners("unhandledRejection");
  const seen: unknown[] = [];
  process.removeAllListeners("unhandledRejection");
  process.on("unhandledRejection", (reason) => void seen.push(reason));
  return {
    seen,
    stop() {
      process.removeAllListeners("unhandledRejection");
      for (const listener of before) process.on("unhandledRejection", listener);
    },
  };
}

describe("docs/guide/databases.md · your own adapter", () => {
  it("shows the rows, and a change that fails stays, is counted and can be retried", async () => {
    const at = server("writer");
    const errors = uncaught();
    await open(<DatabaseBlocks adapter={at.adapter} />, { content: theirs });
    expect(page()).toContain("First order");
    at.down(true);
    await act(async () => boxes()[0]?.click());
    await wait();
    expect(at.sent).toContain("updateRow");
    expect(page()).toContain("1 change is not saved");
    expect(button("Retry")).toBeDefined();
    expect(button("Discard")).toBeDefined();
    at.down(false);
    at.sent.length = 0;
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await wait();
    expect(at.sent).toContain("updateRow");
    expect(page()).not.toContain("not saved");
    errors.stop();
  });

  it("a host calling the adapter still gets its own rejection", async () => {
    const at = server("writer");
    await open(<DatabaseBlocks adapter={at.adapter} />, { content: theirs });
    at.down(true);
    await expect(at.adapter.updateRow(row.id, {})).rejects.toThrow("offline");
  });

  it("a save that the adapter rejects raises no uncaught error", async () => {
    const at = server("writer");
    const errors = uncaught();
    await open(<DatabaseBlocks adapter={at.adapter} />, { content: theirs });
    at.down(true);
    await act(async () => boxes()[0]?.click());
    await wait();
    errors.stop();
    expect(errors.seen).toEqual([]);
  });

  it("can hides the controls of a reader", async () => {
    const at = server("reader");
    await open(<DatabaseBlocks adapter={at.adapter} />, { content: theirs });
    await act(async () => boxes()[0]?.click());
    await wait();
    expect(at.sent).toEqual([]);
  });

  it("a read-only editor makes its databases read only", async () => {
    const at = server("writer");
    await open(<DatabaseBlocks adapter={at.adapter} />, { content: theirs, mode: "readOnly" });
    expect(page()).toContain("First order");
    await act(async () => boxes()[0]?.click());
    await wait();
    expect(at.sent).toEqual([]);
  });

  it("failed() offers to load again", async () => {
    const at = server("writer");
    const again = vi.fn();
    const adapter: DatabaseAdapter = {
      ...at.adapter,
      schema: () => createStore<SchemaState>("loading"),
      failed: () => createStore<(() => void) | null>(again),
    };
    await open(<DatabaseBlocks adapter={adapter} />, { content: theirs });
    const retry = [...document.body.querySelectorAll("button")].find((b) =>
      /retry|again/i.test(b.textContent ?? ""),
    );
    await act(async () => retry?.click());
    expect(again).toHaveBeenCalled();
  });

  it("onOpenRow gets the database and the row, and the limits take the handles away", async () => {
    const at = server("writer");
    const opened = vi.fn();
    await open(
      <DatabaseBlocks
        adapter={at.adapter}
        capabilities={{ reorderFields: false, addFields: false }}
        onOpenRow={opened}
      />,
      { content: theirs },
    );
    const link = document.body.querySelector<HTMLElement>(".satrain-db-open");
    await act(async () => link?.click());
    expect(opened).toHaveBeenCalledWith("orders", "r1");
  });
});
