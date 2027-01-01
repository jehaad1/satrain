import "@satrain/styles/satrain.css";
import { build, createStore, type Store } from "@satrain/core";
import {
  type DatabaseAdapter,
  DatabaseBlocks,
  memoryDatabaseAdapter,
  type Row,
  type RowQuery,
  templateData,
} from "@satrain/database";
import { Editor } from "@satrain/react";
import { StrictMode, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { LOCALE } from "./address.ts";
import { useAnyLocale } from "./any-locale.ts";
import { useLook } from "./look-control.tsx";
import { Page } from "./page.tsx";
import { say } from "./words.ts";

declare global {
  interface Window {
    /** Brings the store of `?down` back, or takes it away. */
    __line?: (up: boolean) => void;
  }
}

const params = new URLSearchParams(location.search);
/** `?own`: no adapter at all. The page starts empty: databases made with the slash menu are kept in the document. */
const OWN = params.has("own");
const ROWS = Math.max(0, Number(params.get("rows") ?? 0) || 0);

/** A demo adapter: the tasks template, optionally padded to `?rows=N` rows (the 100k-row scroll test; `&dated` spreads them over three months). */
function demoAdapter(locale: string): DatabaseAdapter {
  let n = 0;
  const ids = (): string => `r${++n}`;
  const now = Date.parse("2026-03-10T12:00:00Z");
  const tasks = templateData("tasks", { now, locale, ids });
  const rows: Row[] = tasks.rows.map((r) => ({ ...r, createdAt: now, updatedAt: now }));
  const status = ["todo", "doing", "done"] as const;
  const priority = ["low", "medium", "high"] as const;
  for (let i = 0; i < ROWS; i++)
    rows.push({
      id: ids(),
      order: (rows.length + 1) * 1024,
      createdAt: now,
      updatedAt: now,
      values: {
        name: `Generated task ${i + 1}`,
        status: status[i % 3] ?? "todo",
        priority: priority[(i * 7) % 3] ?? "low",
        estimate: (i % 13) + 1,
        done: i % 5 === 0,
        ...(params.has("dated")
          ? { due: new Date(now + (((i * 11) % 90) - 30) * 86_400_000).toISOString().slice(0, 10) }
          : {}),
      },
    });

  // `?timed`: the due date carries a time of day and the calendar opens on its week grid (UTC, so tests are stable).
  const withMore = (base: typeof tasks.schema): typeof tasks.schema =>
    params.get("view") === "list" || params.get("view") === "gallery"
      ? {
          ...base,
          views: [
            ...base.views,
            {
              id: "list",
              name: locale === "ar" ? "قائمة" : "List",
              type: "list",
              visibleFields: base.fields.map((f) => f.id),
            },
            {
              id: "gallery",
              name: locale === "ar" ? "معرض" : "Gallery",
              type: "gallery",
              visibleFields: base.fields.map((f) => f.id),
            },
          ],
        }
      : base;
  const schema0 = params.has("timed")
    ? {
        ...tasks.schema,
        fields: tasks.schema.fields.map((f) =>
          f.id === "due" ? ({ ...f, type: "date", includeTime: true } as typeof f) : f,
        ),
        views: tasks.schema.views.map((v) =>
          v.id === "calendar"
            ? { ...v, config: { ...v.config, dateField: "due", mode: "week", timeZone: "UTC" } }
            : v,
        ),
      }
    : tasks.schema;
  // `?timed&zones`: a "Time zone" text field names each event's own zone; the week grid shows its home time.
  const zoned = params.has("timed") && params.has("zones");
  const schema1 = zoned
    ? {
        ...schema0,
        fields: [...schema0.fields, { id: "tz", name: "Time zone", type: "text" } as never],
        views: schema0.views.map((v) =>
          v.id === "calendar" ? { ...v, config: { ...v.config, zoneField: "tz" } } : v,
        ),
      }
    : schema0;
  const schema = withMore(schema1);
  if (params.has("timed")) {
    const slots: Record<number, string | { start: string; end: string }> = {
      0: { start: "2026-03-10T09:00:00.000Z", end: "2026-03-10T10:30:00.000Z" },
      1: { start: "2026-03-10T10:00:00.000Z", end: "2026-03-10T11:00:00.000Z" },
      2: "2026-03-11T14:00:00.000Z",
      3: { start: "2026-03-12T08:30:00.000Z", end: "2026-03-12T09:00:00.000Z" },
      4: "2026-03-11",
      // `?timed&crowd`: a third event in the Mar 10 cluster (09:30 to 10:45), so three events overlap on one day.
      ...(params.has("crowd")
        ? { 5: { start: "2026-03-10T09:30:00.000Z", end: "2026-03-10T10:45:00.000Z" } }
        : {}),
    };
    rows.forEach((r, i) => {
      const slot = slots[i];
      if (slot !== undefined) rows[i] = { ...r, values: { ...r.values, due: slot } };
    });
    if (zoned && rows[1])
      rows[1] = { ...rows[1], values: { ...rows[1].values, tz: "America/New_York" } };
  }
  const crm = templateData("crm", { now, locale, ids });
  // `?relations`: a Projects database linked to Tasks, with a rollup of the estimates (cross-database computed values).
  const link = (from: number, to: number): string[] => rows.slice(from, to).map((r) => r.id);
  const projects = {
    schema: {
      name: locale === "ar" ? "المشاريع" : "Projects",
      fields: [
        { id: "name", name: locale === "ar" ? "الاسم" : "Name", type: "text" },
        {
          id: "tasks",
          name: locale === "ar" ? "المهام" : "Tasks",
          type: "relation",
          target: "tasks",
        },
        {
          id: "hours",
          name: locale === "ar" ? "مجموع الساعات" : "Total hours",
          type: "rollup",
          relation: "tasks",
          field: "estimate",
          fn: "sum",
        },
        {
          id: "count",
          name: locale === "ar" ? "عدد المهام" : "Task count",
          type: "rollup",
          relation: "tasks",
          field: "name",
          fn: "count",
        },
      ],
      views: [
        {
          id: "table",
          name: locale === "ar" ? "الكل" : "All projects",
          type: "table",
          visibleFields: ["name", "tasks", "hours", "count"],
        },
      ],
    } as const,
    rows: [
      {
        id: "p-apollo",
        order: 1,
        createdAt: now,
        updatedAt: now,
        values: { name: "Apollo", tasks: link(0, 3) },
      },
      {
        id: "p-zeus",
        order: 2,
        createdAt: now,
        updatedAt: now,
        values: { name: "Zeus", tasks: link(3, 5) },
      },
      { id: "p-empty", order: 3, createdAt: now, updatedAt: now, values: { name: "Empty" } },
    ] satisfies Row[],
  };
  return shaky(
    memoryDatabaseAdapter({
      clock: () => now,
      ids,
      locale,
      ...(params.has("readonly") ? { can: () => false } : {}),
      databases: {
        tasks: { schema, rows: params.has("empty") ? [] : rows }, // `?empty`: a database nobody has used yet
        ...(params.has("relations") ? { projects } : {}),
        crm: {
          schema: crm.schema,
          rows: crm.rows.map((r) => ({ ...r, createdAt: now, updatedAt: now })),
        },
      },
    }),
  );
}

let up = !params.has("down");
window.__line = (on) => {
  up = on;
};

/**
 * A store on a bad line: `?slow=ms` answers late, `?down=save` refuses every change and `?down=load` does not load,
 * until `window.__line(true)` brings it back.
 */
function shaky(store: ReturnType<typeof memoryDatabaseAdapter>): DatabaseAdapter {
  const slow = Number(params.get("slow") ?? 0);
  const down = params.get("down");
  if (!slow && !down) return store;
  const wait = (): Promise<void> => new Promise((done) => setTimeout(done, slow));
  const send =
    <A extends readonly unknown[], R>(fn: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      await wait();
      if (!up && down === "save") throw new Error("offline");
      return fn(...args);
    };
  const failed = createStore<(() => void) | null>(null);
  const late = <T,>(from: Store<T>): Store<T | "loading"> => {
    const to = createStore<T | "loading">("loading");
    const load = (): void => {
      failed.set(null);
      void wait().then(() => {
        if (!up && down === "load") failed.set(load);
        else {
          to.set(from.getSnapshot());
          from.subscribe(() => to.set(from.getSnapshot()));
        }
      });
    };
    load();
    return to;
  };
  return {
    ...store,
    failed: () => failed,
    schema: once((id: string) => late(store.schema(id))),
    rows: once((id: string, query: RowQuery) => late(store.rows(id, query))),
    createRow: send(store.createRow),
    updateRow: send(store.updateRow),
    deleteRows: send(store.deleteRows),
    moveRow: send(store.moveRow),
    updateSchema: send(store.updateSchema),
    saveView: send(store.saveView),
    deleteView: send(store.deleteView),
  };
}

/** The same store for the same question, as a real client keeps it. */
function once<A extends readonly unknown[], R>(make: (...args: A) => R): (...args: A) => R {
  const known = new Map<string, R>();
  return (...args) => {
    const key = JSON.stringify(args);
    const old = known.get(key);
    if (old !== undefined) return old;
    const fresh = make(...args);
    known.set(key, fresh);
    return fresh;
  };
}

function App(): React.JSX.Element {
  const look = useLook();
  const locale = useAnyLocale(look.locale);
  const adapter = useMemo(() => demoAdapter(LOCALE), []);
  const view = params.get("view");
  const content = useMemo(
    () =>
      build.doc(
        build.h(1, build.text(say("Spring release", "إصدار الربيع"))),
        build.p(
          build.text(
            say(
              "Everything that has to be ready before the first of April. The design is done, the words are not.",
              "كل ما يجب أن يكون جاهزا قبل أول أبريل. انتهى التصميم، وبقيت الكلمات.",
            ),
          ),
        ),
        build.node("database", { databaseId: "tasks", viewId: view ?? "table" } as never),
        build.p(
          build.text(
            say(
              "Huda answers questions every morning at 9:30.",
              "تجيب هدى عن الأسئلة كل صباح في 9:30.",
            ),
          ),
        ),
        ...(params.has("relations")
          ? [
              build.node("database", { databaseId: "projects", viewId: "table" } as never),
              build.p(build.text("After projects.")),
            ]
          : []),
        ...(params.has("two")
          ? [
              build.node("database", {
                databaseId: "crm",
                viewId: "board",
                showTitle: true,
              } as never),
              build.p(build.text("The end.")),
            ]
          : []),
      ),
    [view],
  );
  return (
    <Page title={say("Release", "الإصدار")} look={look}>
      <section className="pg-doc" aria-label={say("Release", "الإصدار")}>
        <Editor
          preset="blocks"
          features={{ database: true }}
          locale={locale}
          {...(OWN ? {} : { content })}
          theme={look.theme}
          onReady={(editor) => {
            if (new URLSearchParams(location.search).has("diagnostics")) {
              window.__satrain = { ...window.__satrain, ["db"]: editor };
            }
          }}
          toolbar={false}
          statusBar={false}
        >
          <DatabaseBlocks
            {...(OWN ? {} : { adapter })}
            now={Date.parse("2026-03-10T12:00:00Z")}
            {...(params.get("caps") === "off"
              ? {
                  capabilities: {
                    reorderRows: false,
                    reorderFields: false,
                    reorderColumns: false,
                    addRows: false,
                    addFields: false,
                    addColumns: false,
                    createRange: false,
                  },
                }
              : {})}
          />
        </Editor>
      </section>
    </Page>
  );
}

const container = document.getElementById("root");
if (container)
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
