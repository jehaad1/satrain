import { createTranslator, localeDir, type Translator } from "@satrain/core";
import { renderToStaticMarkup } from "react-dom/server";
import { computeFormulas } from "./formula/index.ts";
import { DATABASE_MESSAGES } from "./i18n/index.ts";
import type { DatabaseSchema, Field, Row, View } from "./model.ts";
import { evaluateQuery, groupRows } from "./query.ts";
import { computeRollups, mergeComputed, rowTitle } from "./relations.ts";
import { ChartSvg } from "./ui/chart/chart-svg.tsx";
import { chartColors } from "./ui/chart/colors.ts";
import { groupLabel } from "./ui/group-label.ts";
import {
  cellOf,
  cellText,
  isFormulaError,
  optionLabel,
  readsLtr,
  type ValueContext,
} from "./values.ts";
import { spanOfCell } from "./view/calendar-math.ts";
import { buildChart, chartConfigOf } from "./view/chart-math.ts";
import { titleFieldOf, visibleFieldsOf } from "./view/model.ts";

/** Options of {@link renderDatabaseHtml}. */
export interface StaticOptions {
  readonly schema: DatabaseSchema;
  readonly rows: readonly Row[];
  /** View to render (default: the first). */
  readonly viewId?: string | null;
  readonly locale?: string;
  /** "Now" for relative filters and formulas (default: the real clock). */
  readonly now?: number;
  /** Rows rendered at most (a published page is not a data export). Default 200. */
  readonly limit?: number;
  readonly dir?: "ltr" | "rtl";
  /** Name of a person whose id is stored; without it the id is shown. */
  readonly nameOf?: (userId: string) => string | null | undefined;
  /**
   * Other databases that relation and rollup fields point at (`id → schema + rows`). Without them relation cells show
   * a neutral placeholder and rollups are empty: a static render never fetches.
   */
  readonly related?: Readonly<
    Record<string, { readonly schema: DatabaseSchema; readonly rows: readonly Row[] }>
  >;
}

/** The words of a static page, in its language. A language without words of its own reads in English. */
function wordsOf(locale: string): Translator["t"] {
  const id = locale.toLowerCase().split("-")[0] ?? "";
  const own = DATABASE_MESSAGES[id];
  const messages = { ...DATABASE_MESSAGES["en"], ...own };
  return createTranslator({ id: own ? id : "en", dir: localeDir(locale), messages, intl: locale })
    .t;
}

function Cell({
  field,
  row,
  ctx,
}: {
  field: Field;
  row: Row;
  ctx: ValueContext;
}): React.JSX.Element {
  const v = cellOf(row, field, ctx);
  if (isFormulaError(v)) return <span className="satrain-db-error">{v.error}</span>;
  if (field.type === "select" && typeof v === "string") {
    const color = field.options.find((o) => o.id === v)?.color ?? "gray";
    return (
      <span className="satrain-db-chip" data-color={color}>
        <bdi dir="auto">{optionLabel(field, v)}</bdi>
      </span>
    );
  }
  if (field.type === "multiSelect" && Array.isArray(v))
    return (
      <span className="satrain-db-chips">
        {v.map((id) => (
          <span
            key={String(id)}
            className="satrain-db-chip"
            data-color={field.options.find((o) => o.id === id)?.color ?? "gray"}
          >
            <bdi dir="auto">{optionLabel(field, String(id))}</bdi>
          </span>
        ))}
      </span>
    );
  const text = cellText(field, v, ctx);
  return readsLtr(field) ? <span dir="ltr">{text}</span> : <>{text}</>;
}

function StaticView({
  schema,
  rows,
  view,
  ctx,
  t,
  limit,
  dir,
}: {
  schema: DatabaseSchema;
  rows: readonly Row[];
  view: View;
  ctx: ValueContext;
  t: Translator["t"];
  limit: number;
  dir: "ltr" | "rtl";
}): React.JSX.Element {
  const page = evaluateQuery(
    rows,
    schema.fields,
    {
      limit,
      ...(view.filter ? { filter: view.filter } : {}),
      ...(view.sort ? { sort: view.sort } : {}),
    },
    ctx,
  );
  const shown = page.rows;
  const fields = visibleFieldsOf(view, schema.fields);
  const title = titleFieldOf(schema.fields);
  const note =
    page.totalCount > shown.length ? (
      <p className="satrain-db-muted">
        {shown.length} / {page.totalCount}
      </p>
    ) : null;
  if (view.type === "board" && view.group) {
    const groupField = schema.fields.find((f) => f.id === view.group?.field);
    return (
      <section className="satrain-db-board" aria-label={schema.name}>
        {groupRows(shown, schema.fields, view.group, ctx, view.sort).map((g) => (
          <section
            key={g.key ?? "\u0000"}
            className="satrain-db-column"
            data-tint={
              groupField?.type === "select"
                ? groupField.options.find((o) => o.id === g.key)?.color
                : undefined
            }
            aria-label={groupLabel(groupField, g.key, t, ctx)}
          >
            <header className="satrain-db-column__head">
              {groupLabel(groupField, g.key, t, ctx)}{" "}
              <span className="satrain-db-group__count">{g.rows.length}</span>
            </header>
            <ul className="satrain-db-column__cards">
              {g.rows.map((r) => (
                <li key={r.id} className="satrain-db-card">
                  <div className="satrain-db-card__body">
                    <div className="satrain-db-card__title">
                      {title ? cellText(title, cellOf(r, title, ctx), ctx) : r.id}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </section>
    );
  }
  if (view.type === "chart") {
    const config = chartConfigOf(view.config, schema.fields);
    const data = buildChart(shown, schema.fields, config, ctx, (field, key) =>
      groupLabel(field, key, t, ctx),
    );
    const nf = new Intl.NumberFormat(ctx.locale, { maximumFractionDigits: 2 });
    return (
      <figure className="satrain-db-figure">
        <ChartSvg
          kind={config.kind}
          size={{ w: 640, h: 340 }}
          data={data}
          dir={dir}
          label={schema.name}
          format={(n) => nf.format(n)}
          xLabel={(n) => nf.format(n)}
          colors={chartColors(config, schema.fields, data)}
        />
        <figcaption className="satrain-sr-only">{schema.name}</figcaption>
      </figure>
    );
  }
  if (view.type === "calendar" || view.type === "timeline") {
    const dateField =
      schema.fields.find(
        (f) =>
          f.id ===
          (view.type === "calendar" ? view.config?.["dateField"] : view.config?.["startField"]),
      ) ?? schema.fields.find((f) => f.type === "date");
    const dated = dateField
      ? shown
          .flatMap((r) => {
            const s = spanOfCell(cellOf(r, dateField, ctx) as never);
            return s ? [{ r, s }] : [];
          })
          .sort((a, b) => a.s.start - b.s.start)
      : []; // as-ok: formula errors yield no span
    return (
      <table className="satrain-db-datatable">
        <caption>{schema.name}</caption>
        <thead>
          <tr>
            <th scope="col">{dateField?.name}</th>
            <th scope="col">{title?.name}</th>
          </tr>
        </thead>
        <tbody>
          {dated.map(({ r }) => (
            <tr key={r.id}>
              <td>{dateField ? <Cell field={dateField} row={r} ctx={ctx} /> : null}</td>
              <td>{title ? cellText(title, cellOf(r, title, ctx), ctx) : r.id}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return (
    <>
      <table className="satrain-db-datatable">
        <caption>{schema.name}</caption>
        <thead>
          <tr>
            {fields.map((f) => (
              <th key={f.id} scope="col">
                {f.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.id}>
              {fields.map((f) => (
                <td key={f.id}>
                  <Cell field={f} row={r} ctx={ctx} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {note}
    </>
  );
}

/**
 * Render a database view to a static HTML string: no client JavaScript, no editor: a table for table / list / gallery,
 * columns for boards, an SVG chart, a dated list for calendars and timelines. Everything is escaped by React. Feed the
 * result to `<Content databases={{ [databaseId]: html }} />` for SSR / published pages.
 *
 * @example
 * const html = renderDatabaseHtml({ schema, rows, viewId: "table", locale: "en" });
 * @since 0.1.0
 */
export function renderDatabaseHtml(options: StaticOptions): string {
  const { schema, rows } = options;
  const locale = options.locale ?? "en";
  const now = options.now ?? Date.now();
  const view = schema.views.find((v) => v.id === options.viewId) ?? schema.views[0];
  if (!view) return "";
  const limit = options.limit ?? 200;
  const ctx = staticContext(options, locale, now);
  return renderToStaticMarkup(
    <div className="satrain-db satrain-db--static">
      <StaticView
        schema={schema}
        rows={rows}
        view={view}
        ctx={ctx}
        t={wordsOf(locale)}
        limit={limit}
        dir={options.dir ?? localeDir(locale)}
      />
    </div>,
  );
}

/** Value context of a static render: formulas, plus rollups and linked-row titles when the related databases are given. */
function staticContext(options: StaticOptions, locale: string, now: number): ValueContext {
  const { schema, rows, related = {} } = options;
  const base: ValueContext = { locale, now };
  const titleOf = (databaseId: string, rowId: string): string | null => {
    const db = related[databaseId];
    // Without the related database a static page cannot know the title; never leak the id.
    if (!db) return "…";
    const row = db.rows.find((r) => r.id === rowId);
    return row ? rowTitle(db.schema, row, base) : null;
  };
  // A rollup whose database was not supplied stays empty instead of showing #REF.
  const available = schema.fields.filter((f) => {
    if (f.type !== "rollup") return true;
    const relation = schema.fields.find((x) => x.id === f.relation);
    return relation?.type !== "relation" || related[relation.target] !== undefined;
  });
  const rollups = computeRollups(rows, available, base, {
    schema: (id) => related[id]?.schema ?? null,
    row: (id, rowId) => related[id]?.rows.find((r) => r.id === rowId),
    // Related databases contribute their own formulas, not rollups of rollups (a static page stays one level deep).
    computed: (id) => {
      const db = related[id];
      return db ? computeFormulas(db.rows, db.schema.fields, base) : new Map();
    },
  });
  return {
    locale,
    now,
    titleOf,
    ...(options.nameOf ? { nameOf: options.nameOf } : {}),
    computed: mergeComputed(
      rollups,
      computeFormulas(rows, schema.fields, { ...base, base: rollups }),
    ),
  };
}
