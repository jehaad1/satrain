import { Menu } from "@satrain/react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { aggregate, aggregatesFor } from "../../aggregate.ts";
import type { AggregateFn, Field, FieldId, Row } from "../../model.ts";
import { readsLtr } from "../../values.ts";
import { formatAggregate } from "../../view/summary.ts";
import { useDatabaseUI } from "../context.tsx";
import { useCoarsePointer } from "../hooks.ts";
import { type Column, gridSizes, templateOf, totalWidth } from "./layout.ts";

/** The number of a sum has to show whole: half of one reads as another. */
const SEEN = 0.99;

/** Props of {@link TableFooter}. */
export interface TableFooterProps {
  readonly columns: readonly Column[];
  readonly rows: readonly Row[];
  readonly summary: Readonly<Record<FieldId, AggregateFn>>;
  /** More rows exist than are loaded: summaries cover only the loaded ones (said in the tooltip). */
  readonly partial: boolean;
  /** Choose the summary of a column (the table view opens the {@link SummaryMenu}). */
  readonly onOpen: (menu: { field: FieldId; anchor: HTMLElement }) => void;
  readonly rowIndex: number;
}

/** The summary row (count, sum, average, … per column), computed over the loaded rows. Shown once a column has one. */
export function TableFooter({
  columns,
  rows,
  summary,
  partial,
  onOpen,
  rowIndex,
}: TableFooterProps): React.JSX.Element {
  const { t, ctx, can } = useDatabaseUI();
  const agg = (fn: AggregateFn): string => t(`database.agg.${fn}` as "database.agg.count");
  const height = gridSizes(useCoarsePointer()).footer;
  // Each sum reads every row, and the table draws again on every step of a scroll.
  const sums = useMemo(() => {
    const out = new Map<FieldId, string>();
    for (const { field } of columns) {
      const fn = summary[field.id];
      if (fn) out.set(field.id, formatAggregate(fn, field, aggregate(fn, field, rows, ctx), ctx));
    }
    return out;
  }, [columns, summary, rows, ctx]);
  const [row, setRow] = useState<HTMLDivElement | null>(null);
  const away = useOutOfView(
    row,
    columns
      .map((c) => c.field.id)
      .filter((id) => summary[id])
      .join(),
  );
  return (
    <div
      ref={setRow}
      role="row"
      aria-rowindex={rowIndex}
      className="satrain-db-row satrain-db-row--foot"
      style={{
        gridTemplateColumns: templateOf(columns),
        inlineSize: totalWidth(columns),
        blockSize: height,
      }}
    >
      <div
        role="gridcell"
        className="satrain-db-td satrain-db-td--lead"
        data-frozen=""
        style={{ insetInlineStart: 0 }}
      />
      {columns.map((c, i) => {
        const fn = summary[c.field.id];
        return (
          <div
            key={c.field.id}
            role="gridcell"
            className="satrain-db-td satrain-db-td--sum"
            {...(c.frozen ? { "data-frozen": "" } : {})}
            data-sum={fn ? "" : undefined}
            data-numbers={fn && readsLtr(c.field) ? "" : undefined}
            style={c.frozen ? { insetInlineStart: c.offset } : undefined}
          >
            <button
              type="button"
              tabIndex={-1}
              className="satrain-db-sum"
              aria-haspopup="menu"
              aria-label={`${c.field.name}: ${t("database.summary.title")}`}
              data-tip={partial && fn ? t("database.summary.loaded") : t("database.summary.title")}
              disabled={!can("editView")}
              onClick={(e) => onOpen({ field: c.field.id, anchor: e.currentTarget })}
              data-col={i}
            >
              {fn ? (
                <Sum name={agg(fn)} value={sums.get(c.field.id) ?? ""} />
              ) : (
                <span className="satrain-db-sum__hint" aria-hidden="true">
                  {t("database.summary.title")}
                </span>
              )}
            </button>
          </div>
        );
      })}
      {away ? (
        // The cells hold the same sums for assistive technology.
        <div className="satrain-db-sum-away" aria-hidden="true">
          <span>
            {" "}
            {columns.map((c) => {
              const fn = summary[c.field.id];
              if (!fn) return null;
              return (
                <Fragment key={c.field.id}>
                  <bdi>{c.field.name}</bdi>{" "}
                  <Sum name={agg(fn)} value={sums.get(c.field.id) ?? ""} />
                </Fragment>
              );
            })}
          </span>
        </div>
      ) : null}
    </div>
  );
}

function Sum({
  name,
  value,
}: {
  readonly name: string;
  readonly value: string;
}): React.JSX.Element {
  return (
    <>
      <span className="satrain-db-sum__label">{name}</span>{" "}
      <span className="satrain-db-sum__value">{value}</span>
    </>
  );
}

/**
 * Is every sum of the row scrolled out of view? On a wide table the row would look like an empty one, so it says its
 * sums at the start instead. `sums` names the shown columns that have one (another set is watched anew: a column that
 * comes back has a new cell).
 */
function useOutOfView(row: HTMLElement | null, sums: string): boolean {
  const [away, setAway] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `sums` decides which cells there are to watch
  useEffect(() => {
    const view = row?.ownerDocument.defaultView;
    if (!row || !view || !("IntersectionObserver" in view)) return;
    const seen = new Map<Element, boolean>();
    const observer = new view.IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target, e.intersectionRatio >= SEEN);
        setAway(![...seen.values()].includes(true));
      },
      { root: row.closest(".satrain-db-scroll"), threshold: SEEN },
    );
    for (const cell of row.querySelectorAll("[data-sum] .satrain-db-sum__value"))
      observer.observe(cell);
    return () => observer.disconnect();
  }, [row, sums]);
  return away;
}

/** The menu that chooses a column's summary, from the column header or from the summary row. */
export function SummaryMenu({
  field,
  anchor,
  fn,
  onPick,
  onClose,
}: {
  readonly field: Field;
  readonly anchor: HTMLElement;
  readonly fn: AggregateFn | undefined;
  readonly onPick: (fn: AggregateFn | null) => void;
  readonly onClose: () => void;
}): React.JSX.Element {
  const { t, dir } = useDatabaseUI();
  return (
    <Menu
      open
      anchor={anchor}
      dir={dir}
      label={t("database.summary.title")}
      items={[
        { id: "none", label: t("database.summary.none"), checked: fn === undefined },
        ...aggregatesFor(field).map((id) => ({
          id,
          label: t(`database.agg.${id}` as "database.agg.count"),
          checked: fn === id,
        })),
      ]}
      onSelect={(id) => {
        onClose();
        onPick(id === "none" ? null : (id as AggregateFn)); // as-ok: the ids are the aggregates listed above
      }}
      onDismiss={onClose}
    />
  );
}
