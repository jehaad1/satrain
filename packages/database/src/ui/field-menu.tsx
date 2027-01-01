import { Menu } from "@satrain/react";
import type { Field } from "../model.ts";
import { useDatabaseUI } from "./context.tsx";
import { FieldIcon } from "./field-icon.tsx";

/** Pick one of the fields, by its icon and name (type to jump to one). */
export function FieldMenu({
  anchor,
  label,
  fields,
  onPick,
  onClose,
}: {
  readonly anchor: HTMLElement | null;
  readonly label: string;
  readonly fields: readonly Field[];
  readonly onPick: (field: Field) => void;
  readonly onClose: () => void;
}): React.JSX.Element {
  const { dir } = useDatabaseUI();
  return (
    <Menu
      open
      anchor={anchor}
      dir={dir}
      label={label}
      itemRole="menuitem"
      items={fields.map((f) => ({ id: f.id, label: f.name, icon: <FieldIcon type={f.type} /> }))}
      onSelect={(id) => {
        const field = fields.find((f) => f.id === id);
        if (field) onPick(field);
      }}
      onDismiss={onClose}
    />
  );
}
