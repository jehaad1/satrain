import { Icon, IconButton, Menu } from "@satrain/react";
import type { Field, GroupSpec, SortSpec } from "../../model.ts";
import { setSort } from "../../view/model.ts";
import { AddFieldButton } from "../add-button.tsx";
import { Choice } from "../choice.tsx";
import { useDatabaseUI } from "../context.tsx";
import { FieldIcon } from "../field-icon.tsx";
import { FieldMenu } from "../field-menu.tsx";
import { Panel } from "../panel.tsx";

interface Base {
  readonly anchor: HTMLElement | null;
  readonly onClose: () => void;
}

/** The fields as the options of a {@link Choice}. */
export const fieldOptions = (
  fields: readonly Field[],
): { id: string; label: string; icon: React.ReactNode }[] =>
  fields.map((f) => ({ id: f.id, label: f.name, icon: <FieldIcon type={f.type} /> }));

/** The sort editor: an ordered list of (field, direction) keys. With none it starts with the fields to sort by. */
export function SortPopover({
  anchor,
  onClose,
  sort,
  onChange,
}: Base & {
  sort: readonly SortSpec[];
  onChange: (next: readonly SortSpec[]) => void;
}): React.JSX.Element {
  const { t, dir, fields } = useDatabaseUI();
  const unused = fields.filter((f) => !sort.some((s) => s.field === f.id));
  const add = (f: Field): void => onChange(setSort(sort, f.id, "asc"));
  if (sort.length === 0)
    return (
      <FieldMenu
        anchor={anchor}
        label={t("database.sort.add")}
        fields={fields}
        onPick={add}
        onClose={onClose}
      />
    );
  return (
    <Panel anchor={anchor} dir={dir} label={t("database.sort.title")} onDismiss={onClose}>
      <div className="satrain-db-dialog satrain-db-sorts">
        {sort.map((s, i) => (
          <div key={s.field} className="satrain-db-condition" data-kind="sort">
            <Choice
              label={t("database.filter.field")}
              value={s.field}
              options={fieldOptions(fields.filter((f) => f.id === s.field || unused.includes(f)))}
              onChange={(id) => onChange(sort.map((x, k) => (k === i ? { ...x, field: id } : x)))}
            />
            <Choice
              label={t("database.sort.title")}
              value={s.dir}
              options={[
                { id: "asc", label: t("database.sort.asc") },
                { id: "desc", label: t("database.sort.desc") },
              ]}
              onChange={(id) => onChange(sort.map((x, k) => (k === i ? { ...x, dir: id } : x)))}
            />
            <IconButton
              icon="x"
              label={t("database.sort.remove")}
              onClick={() => {
                onChange(setSort(sort, s.field, null));
                if (sort.length === 1) onClose();
              }}
            />
          </div>
        ))}
        {unused.length > 0 ? (
          <AddFieldButton label={t("database.sort.add")} fields={unused} onPick={add} />
        ) : null}
      </div>
    </Panel>
  );
}

/** Files are no group; everything else is. */
const groupable = (type: string): boolean => type !== "files";

/** What the rows are grouped by, and whether empty groups are shown. */
export function GroupMenu({
  anchor,
  onClose,
  group,
  onChange,
}: Base & {
  group: GroupSpec | undefined;
  onChange: (next: GroupSpec | undefined) => void;
}): React.JSX.Element {
  const { t, dir, fields } = useDatabaseUI();
  return (
    <Menu
      open
      anchor={anchor}
      dir={dir}
      label={t("database.group.title")}
      items={[
        {
          id: "none",
          label: t("database.group.none"),
          checked: !group,
          icon: <Icon name="rows" />,
        },
        ...fields
          .filter((f) => groupable(f.type))
          .map((f) => ({
            id: `by:${f.id}`,
            label: f.name,
            checked: group?.field === f.id,
            icon: <FieldIcon type={f.type} />,
          })),
        ...(group
          ? [
              { kind: "separator", id: "sep" } as const,
              {
                id: "hideEmpty",
                label: t("database.group.hideEmpty"),
                checked: group.hideEmpty === true,
                icon: <Icon name="eye" />,
              },
            ]
          : []),
      ]}
      onSelect={(id) => {
        onClose();
        if (id === "hideEmpty" && group) onChange({ ...group, hideEmpty: !group.hideEmpty });
        else onChange(id.startsWith("by:") ? { ...group, field: id.slice(3) } : undefined);
      }}
      onDismiss={onClose}
    />
  );
}
