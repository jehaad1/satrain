import { IconButton } from "@satrain/react";
import { useState } from "react";
import { operatorsFor } from "../../filter.ts";
import type { Field, FilterCondition, FilterGroup, FilterOp } from "../../model.ts";
import {
  addAt,
  countConditions,
  editAt,
  emptyGroup,
  valueKind,
  withField,
  withOperator,
} from "../../view/filter-ui.ts";
import { AddButton, AddFieldButton } from "../add-button.tsx";
import { Choice } from "../choice.tsx";
import { useDatabaseUI } from "../context.tsx";
import { FieldMenu } from "../field-menu.tsx";
import { Panel } from "../panel.tsx";
import { ValueEditor } from "./filter-value.tsx";
import { fieldOptions } from "./popovers.tsx";

/** Props of {@link FilterPopover}. */
export interface FilterPopoverProps {
  readonly anchor: HTMLElement | null;
  readonly filter: FilterGroup;
  readonly onChange: (next: FilterGroup) => void;
  readonly onClose: () => void;
  /** The last condition was taken away. */
  readonly onEmpty: () => void;
}

/**
 * The filter editor: AND / OR groups (nested once), a line per condition (field, operator, value). With no condition
 * yet it starts with the fields to filter by, and it closes with the last one.
 */
export function FilterPopover({
  anchor,
  filter,
  onChange,
  onClose,
  onEmpty,
}: FilterPopoverProps): React.JSX.Element {
  const { t, dir, fields } = useDatabaseUI();
  /** Where the condition is that was just added. */
  const [fresh, setFresh] = useState<string | null>(null);
  const add = (at: readonly number[], count: number, field: Field): void => {
    setFresh([...at, count].join("."));
    onChange(addAt(filter, at, withField(field)));
  };
  const change = (next: FilterGroup): void => {
    onChange(next);
    if (next.items.length === 0) onEmpty();
  };
  if (filter.items.length === 0)
    return (
      <FieldMenu
        anchor={anchor}
        label={t("database.filter.add")}
        fields={fields}
        onPick={(f) => add([], 0, f)}
        onClose={onClose}
      />
    );
  return (
    <Panel anchor={anchor} dir={dir} label={t("database.filter.title")} onDismiss={onClose}>
      <div className="satrain-db-dialog satrain-db-filters">
        <GroupEditor
          group={filter}
          path={[]}
          root={filter}
          onChange={change}
          onAdd={add}
          fresh={fresh}
        />
        <div className="satrain-db-filters__add">
          <AddFieldButton
            label={t("database.filter.add")}
            fields={fields}
            onPick={(f) => add([], filter.items.length, f)}
          />
          {countConditions(filter) > 0 ? (
            <AddButton
              label={t("database.filter.addGroup")}
              onClick={() => onChange(addAt(filter, [], emptyGroup()))}
            />
          ) : null}
        </div>
      </div>
    </Panel>
  );
}

function GroupEditor({
  group,
  path,
  root,
  onChange,
  onAdd,
  fresh,
}: {
  group: FilterGroup;
  path: readonly number[];
  root: FilterGroup;
  onChange: (next: FilterGroup) => void;
  onAdd: (at: readonly number[], count: number, field: Field) => void;
  fresh: string | null;
}): React.JSX.Element {
  const { t, fields } = useDatabaseUI();
  return (
    <div className="satrain-db-group-editor">
      {group.items.length > 1 ? (
        <Choice
          look="quiet"
          label={t("database.filter.title")}
          value={group.mode}
          options={[
            { id: "and", label: t("database.filter.matchAll") },
            { id: "or", label: t("database.filter.matchAny") },
          ]}
          onChange={(mode) => onChange(editAt(root, path, { ...group, mode }))}
        />
      ) : null}
      {group.items.map((item, i) => {
        const here = [...path, i];
        const at = here.join(".");
        const remove = (
          <IconButton
            key="remove"
            className="satrain-db-condition__remove"
            icon="x"
            label={t("database.filter.remove")}
            onClick={() => onChange(editAt(root, here, null))}
          />
        );
        return item.kind === "group" ? (
          <div key={`${at}:g`} className="satrain-db-subgroup">
            <GroupEditor
              group={item}
              path={here}
              root={root}
              onChange={onChange}
              onAdd={onAdd}
              fresh={fresh}
            />
            <div className="satrain-db-filters__add">
              <AddFieldButton
                label={t("database.filter.add")}
                fields={fields}
                onPick={(f) => onAdd(here, item.items.length, f)}
              />
              {remove}
            </div>
          </div>
        ) : (
          <ConditionLine
            key={`${at}:${item.field}`}
            cond={item}
            fresh={fresh === at}
            onChange={(c) => onChange(editAt(root, here, c))}
            remove={remove}
          />
        );
      })}
    </div>
  );
}

function ConditionLine({
  cond,
  onChange,
  remove,
  fresh,
}: {
  cond: FilterCondition;
  onChange: (c: FilterCondition) => void;
  remove: React.ReactNode;
  fresh: boolean;
}): React.JSX.Element {
  const { t, fields } = useDatabaseUI();
  const field = fields.find((f) => f.id === cond.field);
  const kind = field ? valueKind(field, cond.op) : "none";
  return (
    <div className="satrain-db-condition" data-kind="filter" data-value={kind}>
      <Choice
        label={t("database.filter.field")}
        value={cond.field}
        options={fieldOptions(fields)}
        placeholder={t("database.filter.unknown")}
        onChange={(id) => {
          const f = fields.find((x) => x.id === id);
          if (f) onChange(withField(f));
        }}
      />
      {field ? (
        <Choice<FilterOp>
          label={t("database.filter.operator")}
          value={cond.op}
          // An operator of an earlier version stays in sight where it is in use.
          options={[...new Set([...operatorsFor(field), cond.op])].map((op) => ({
            id: op,
            label: t(`database.op.${op}` as "database.op.is"),
          }))}
          onChange={(op) => onChange(withOperator(field, cond, op))}
        />
      ) : null}
      {remove}
      {field && kind !== "none" ? (
        <div className="satrain-db-condition__value">
          <ValueEditor
            field={field}
            kind={kind}
            value={cond.value}
            fresh={fresh}
            onChange={(value) => onChange({ ...cond, value })}
          />
        </div>
      ) : null}
    </div>
  );
}
