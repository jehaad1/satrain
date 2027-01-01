import { Icon } from "@satrain/react";
import type { FilterCondition, FilterGroup, View } from "../../model.ts";
import { finished } from "../../view/filter-ui.ts";
import { useDatabaseUI } from "../context.tsx";
import { FieldIcon } from "../field-icon.tsx";
import { conditionText } from "./condition-text.ts";

/** The conditions at the top level of a filter; a group inside it stays one chip. */
const topLevel = (filter: FilterGroup | undefined): readonly (FilterCondition | FilterGroup)[] =>
  filter ? finished(filter).items : [];

/** What the view hides, said in words: one chip per condition (press to change it, the cross takes it away). */
export function Chips({
  view,
  onOpen,
  onFilter,
}: {
  readonly view: View;
  readonly onOpen: (what: "filter", at: HTMLElement) => void;
  readonly onFilter: (next: FilterGroup) => void;
}): React.JSX.Element | null {
  const { t, fieldMap, ctx } = useDatabaseUI();
  const conditions = topLevel(view.filter);
  if (conditions.length === 0) return null;
  return (
    <div className="satrain-db-active">
      <div className="satrain-db-active__chips">
        {conditions.map((c, i) => {
          const field = c.kind === "condition" ? fieldMap.get(c.field) : undefined;
          const text =
            c.kind === "group"
              ? t("database.filter.count", { count: c.items.length })
              : conditionText(c, field, t, ctx);
          return (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: conditions have no ids; the list is small and stateless
              key={i}
              className="satrain-db-active__chip"
            >
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={(e) => onOpen("filter", e.currentTarget.parentElement ?? e.currentTarget)}
              >
                {field ? <FieldIcon type={field.type} /> : <Icon name="filter" />}
                <bdi>{text}</bdi>
              </button>
              <button
                type="button"
                className="satrain-db-active__remove"
                aria-label={t("database.filter.removeNamed", { name: text })}
                onClick={() =>
                  onFilter({
                    kind: "group",
                    mode: view.filter?.mode ?? "and",
                    items: conditions.filter((_, k) => k !== i),
                  })
                }
              >
                <Icon name="x" />
              </button>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/**
 * A filter or an order that nobody else sees yet: keep it in the view or throw it away. It stands at the end of the line
 * of view names, so nothing moves when it comes: the second press on a header meets the header.
 */
export function Draft({
  onSave,
  onReset,
}: {
  readonly onSave: () => void;
  readonly onReset: () => void;
}): React.JSX.Element {
  const { t, can } = useDatabaseUI();
  return (
    <span className="satrain-db-dirty">
      <button type="button" className="satrain-btn" onClick={onReset}>
        {t("database.resetView")}
      </button>
      {can("editView") ? (
        <button
          type="button"
          className="satrain-btn"
          data-tone="accent"
          data-tip={t("database.unsaved")}
          onClick={onSave}
        >
          {t("database.saveView")}
        </button>
      ) : null}
    </span>
  );
}
