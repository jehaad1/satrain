import { Icon, IconButton, Menu } from "@satrain/react";
import { useRef, useState } from "react";
import type { CellValue, Field, Row } from "../../model.ts";
import type { RowPatches } from "../../view/cell-range.ts";
import { isWritable } from "../../view/paste.ts";
import { saveInView } from "../../view/saves.ts";
import { CellEditor } from "../cell-editor.tsx";
import { useDatabaseUI } from "../context.tsx";
import { FieldIcon } from "../field-icon.tsx";
import { Panel } from "../panel.tsx";

/** Fields whose editor is a list of its own; the others need a small panel around their input. */
// module-state-ok: immutable
const OWN_LIST: ReadonlySet<string> = new Set(["select", "multiSelect", "relation", "person"]);

/** What can be done to the picked rows at once: give one property the same value, duplicate, delete. */
export function BulkBar({
  rows,
  fields,
  write,
  onDuplicate,
  onRemove,
  onDone,
}: {
  readonly rows: readonly Row[];
  readonly fields: readonly Field[];
  readonly write: (patches: RowPatches) => Promise<void>;
  readonly onDuplicate: () => void;
  readonly onRemove: () => void;
  readonly onDone: () => void;
}): React.JSX.Element {
  const { t, dir, can, readOnly } = useDatabaseUI();
  const set = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<"menu" | Field | null>(null);
  const editable = can("updateRow") && !readOnly;
  const field = open === "menu" ? null : open;
  const give = (value: CellValue | undefined): void => {
    setOpen(null);
    if (field && value !== undefined)
      saveInView(write(rows.map((row) => ({ row, patch: { [field.id]: value } }))));
  };
  const editor = field ? (
    <CellEditor
      field={field}
      value={null}
      anchor={set.current}
      onCommit={give}
      onCancel={() => setOpen(null)}
    />
  ) : null;
  return (
    <div className="satrain-db-bulk" role="toolbar" aria-label={t("database.bulk")} dir={dir}>
      <span className="satrain-db-bulk__count" role="status">
        {t("database.bulk.count", { count: rows.length })}
      </span>
      {editable ? (
        <button
          ref={set}
          type="button"
          className="satrain-btn"
          aria-haspopup="menu"
          aria-expanded={open === "menu"}
          onClick={() => setOpen(open === null ? "menu" : null)}
        >
          {t("database.bulk.set")} <Icon name="chevron-down" />
        </button>
      ) : null}
      {can("createRow") && !readOnly ? (
        <IconButton icon="copy" label={t("database.row.duplicate")} onClick={onDuplicate} />
      ) : null}
      {can("deleteRow") && !readOnly ? (
        <IconButton icon="trash" label={t("database.row.delete")} onClick={onRemove} />
      ) : null}
      <IconButton icon="x" label={t("database.bulk.done")} onClick={onDone} />
      {open === "menu" ? (
        <Menu
          open
          anchor={set.current}
          dir={dir}
          label={t("database.bulk.set")}
          itemRole="menuitem"
          items={fields
            .filter((f) => isWritable(f) && f.type !== "files")
            .map((f) => ({
              id: f.id,
              label: f.name,
              icon: <FieldIcon type={f.type} />,
            }))}
          onSelect={(id) => {
            const next = fields.find((f) => f.id === id) ?? null;
            if (next?.type !== "checkbox") {
              setOpen(next);
              return;
            }
            setOpen(null);
            // A tick on every row; when all have one already, it is taken away.
            const on = !rows.every((r) => r.values[id] === true);
            saveInView(write(rows.map((row) => ({ row, patch: { [id]: on } }))));
          }}
          onDismiss={() => setOpen(null)}
        />
      ) : null}
      {field && OWN_LIST.has(field.type) ? editor : null}
      {field && !OWN_LIST.has(field.type) ? (
        <Panel anchor={set.current} dir={dir} label={field.name} onDismiss={() => setOpen(null)}>
          <div className="satrain-db-bulk__field">{editor}</div>
        </Panel>
      ) : null}
    </div>
  );
}
